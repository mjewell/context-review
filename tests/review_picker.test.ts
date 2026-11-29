import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { includes } from './expect.ts';
import { GitCase, withoutGit } from './git_case.ts';
import { type Pointer, pickAll } from './review_wizard_case.ts';
import { command, type Result, run } from './scripts.ts';
import { tempDir } from './temp.ts';

const AGENTS = '# Repo\n\nRead `docs/a.md` before you start.\n';

/** A repo with docs in its base commit, a change on top, and a review init started of it. */
class PickerCase extends GitCase {
  env!: NodeJS.ProcessEnv;
  runDir = '';

  async start(files: Readonly<Record<string, string>> = {}): Promise<Result> {
    this.commit('Add the docs', { 'AGENTS.md': AGENTS, 'docs/a.md': 'A.\n', 'docs/b.md': 'B.\n', ...files });
    const base = this.git('rev-parse', 'HEAD');
    this.commit('Change the app', { 'src/app.py': 'x = 2\n' });
    this.env = withoutGit({ TMPDIR: tempDir(this.t, 'context-review-runs-') });
    const result = await this.wizard('init', '--base', base, '--head', 'HEAD', '--command', 'review');
    this.runDir = /review --run (\S+) /.exec(result.stdout)?.[1] ?? '';
    return result;
  }

  wizard(...args: string[]): Promise<Result> {
    return run([...command('review/wizard'), ...args], { cwd: this.repo, env: this.env });
  }

  step(...args: string[]): Promise<Result> {
    return this.wizard('--run', this.runDir, ...args);
  }

  /**
   * The docs each served doc points to, by its path, written where the brief says, then handed in with found. The
   * pointers it didn't follow are by the served doc's path too, and the docs it found by searching are the answer's.
   */
  found(
    answers: Readonly<Record<string, readonly unknown[]>>,
    {
      skipped = {},
      searched = [],
    }: { skipped?: Readonly<Record<string, readonly unknown[]>>; searched?: unknown[] } = {},
  ): Promise<Result> {
    const folder = path.join(this.env.TMPDIR!, 'context-review-answers', path.basename(this.runDir));
    const entries = Object.entries(answers).map(([doc, docs]) => ({ doc, docs, skipped: skipped[doc] ?? [] }));
    fs.writeFileSync(path.join(folder, 'found.json'), JSON.stringify({ answers: entries, searched }));
    return this.step('found');
  }

  /** Every doc read, answering for each from pointers, by the doc's path, until the picker is done. */
  pickAll(pointers: Readonly<Record<string, readonly Pointer[]>>): Promise<string[]> {
    return pickAll(
      (...args) => this.step(...args),
      path.join(this.env.TMPDIR!, 'context-review-answers', path.basename(this.runDir), 'found.json'),
      pointers,
    );
  }
}

const A = { path: 'docs/a.md', quote: 'Read `docs/a.md` before you start.' };

describe('the doc picker', () => {
  test('init names the doc picker on sonnet, and no finders yet', async (t) => {
    const c = await PickerCase.make(t);
    const result = await c.start();
    assert.equal(result.status, 0, result.stderr);
    includes(
      result.stdout,
      'Start one subagent now, in the foreground, with the model sonnet, and give it exactly this prompt: ' +
        `Run \`review --run ${c.runDir} brief picker\` and follow what it says.`,
    );
    assert.doesNotMatch(result.stdout, /uncovered finder/);
  });

  test('init names the model context-review.json sets', async (t) => {
    const c = await PickerCase.make(t);
    const result = await c.start({ 'context-review.json': '{"steps": {"picker": {"model": "haiku"}}}\n' });
    includes(result.stdout, 'with the model haiku,');
  });

  test('init refuses a picker model it cant start', async (t) => {
    const c = await PickerCase.make(t);
    const result = await c.start({ 'context-review.json': '{"steps": {"picker": {"model": "gpt"}}}\n' });
    assert.equal(result.status, 1);
    includes(result.stderr, 'context-review.json breaks its schema:');
    includes(result.stderr, 'steps.picker.model must be one of');
  });

  test('the brief names the repo, the read and found commands, and where each answer goes', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const brief = (await c.step('brief', 'picker')).stdout;
    includes(brief, `The repo is checked out at \`${fs.realpathSync(c.repo)}\``);
    includes(brief, `review --run ${c.runDir} read`);
    includes(brief, `review --run ${c.runDir} found`);
    includes(brief, path.join('context-review-answers', path.basename(c.runDir), 'found.json'));
  });

  test('the brief names the commands that read the change', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const brief = (await c.step('brief', 'picker')).stdout;
    includes(brief, `review --run ${c.runDir} files`);
    includes(brief, `review --run ${c.runDir} diff <path>`);
    includes(brief, `review --run ${c.runDir} log`);
  });

  test('read serves the instruction files first, then each doc found, in the order they were found', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'server/CLAUDE.md': '# Server\n', 'docs/a.md': 'See `b.md`.\n' });
    const read = await c.pickAll({
      'AGENTS.md': [A],
      'docs/a.md': [{ path: 'docs/b.md', quote: 'See `b.md`.' }],
    });
    assert.deepEqual(read, ['AGENTS.md', 'server/CLAUDE.md', 'docs/a.md', 'docs/b.md']);
  });

  test('read prints the docs text after naming it', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const out = (await c.step('read')).stdout;
    assert.ok(out.startsWith(`Doc 1 of 1 found so far: AGENTS.md\n\n${AGENTS}\n`), out);
  });

  test('read prints the same doc again until found takes its answer', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    includes((await c.step('read')).stdout, 'Doc 1 of 1 found so far: AGENTS.md');
    assert.equal((await c.found({ 'AGENTS.md': [A] })).status, 0);
    includes((await c.step('read')).stdout, 'Doc 2 of 2 found so far: docs/a.md');
  });

  test('serves a doc once however many docs point to it', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'docs/a.md': 'See `b.md`, then `../AGENTS.md`.\n', 'docs/b.md': 'Back to `a.md`.\n' });
    const read = await c.pickAll({
      'AGENTS.md': [A],
      'docs/a.md': [{ path: 'docs/b.md', quote: 'See `b.md`' }],
      'docs/b.md': [{ path: 'docs/a.md', quote: 'Back to `a.md`.' }],
    });
    assert.deepEqual(read, ['AGENTS.md', 'docs/a.md', 'docs/b.md']);
  });

  test('read serves the next docs that fit in 20,000 characters together, and a bigger doc alone', async (t) => {
    const c = await PickerCase.make(t);
    const pointsAt = (doc: string) => ({ path: doc, quote: doc });
    await c.start({
      'AGENTS.md': 'Read docs/a.md, docs/b.md and docs/c.md.\n',
      'docs/a.md': `${'a'.repeat(8_000)}\n`,
      'docs/b.md': `${'b'.repeat(8_000)}\n`,
      'docs/c.md': `${'c'.repeat(25_000)}\n`,
    });
    await c.step('read');
    await c.found({ 'AGENTS.md': ['docs/a.md', 'docs/b.md', 'docs/c.md'].map(pointsAt) });
    const served = (out: string) => [...out.matchAll(/^Doc \d+ of \d+ found so far: (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(served((await c.step('read')).stdout), ['docs/a.md', 'docs/b.md']);
    await c.found({ 'docs/a.md': [], 'docs/b.md': [] });
    assert.deepEqual(served((await c.step('read')).stdout), ['docs/c.md']);
  });

  test('read serves a doc longer than a page in pages, and found takes its answer once every page is printed', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'docs/a.md': `${'A long doc.\n'.repeat(4_000)}` });
    await c.step('read');
    await c.found({ 'AGENTS.md': [A] });
    const first = (await c.step('read')).stdout;

    assert.ok(first.startsWith('Doc 2 of 2 found so far: docs/a.md\n\nA long doc.'), first.slice(0, 60));
    assert.ok(first.endsWith('\n(page 1 of 3: run it again with page 2 for more)\n'), first.slice(-80));
    const refused = await c.found({ 'docs/a.md': [] });
    assert.equal(refused.status, 1);
    includes(refused.stderr, `you didn't read every page of docs/a.md: run \`review --run ${c.runDir} read 2\``);
    await c.step('read', '2');
    includes((await c.step('read', '3')).stdout, '(page 3 of 3)\n\nWhen you have read it,');
    assert.equal((await c.found({ 'docs/a.md': [] })).status, 0);
  });

  test('found refuses an answer that leaves out a served doc or names one that isnt served', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'server/AGENTS.md': '# Server\n' });
    await c.step('read');
    const result = await c.found({ 'AGENTS.md': [A], 'docs/b.md': [] });
    assert.equal(result.status, 1);
    includes(result.stderr, 'server/AGENTS.md was served, but your answer has no entry for it');
    includes(result.stderr, 'docs/b.md was not served, so your answer cant have an entry for it');
  });

  test('found refuses an answer before read serves a doc', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const result = await c.found({ 'AGENTS.md': [A] });
    assert.equal(result.status, 1);
    includes(result.stderr, `Not taken: no doc is served yet. Run \`review --run ${c.runDir} read\` to get one.`);
  });

  test('found refuses docs that arent markdown files git would commit, or are instruction files', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    const result = await c.found({
      'AGENTS.md': [
        { ...A, path: 'docs/gone.md' },
        { ...A, path: 'src/app.py' },
        { ...A, path: 'AGENTS.md' },
      ],
    });
    assert.equal(result.status, 1);
    includes(result.stderr, 'docs/gone.md is not a Markdown file git would commit');
    includes(result.stderr, 'src/app.py is not a Markdown file git would commit');
    includes(result.stderr, 'AGENTS.md is an instruction file, which the review reads already');
  });

  test('found refuses a quote that isnt on a line of the doc it served', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    const result = await c.found({ 'AGENTS.md': [{ ...A, quote: 'Read the docs.' }] });
    assert.equal(result.status, 1);
    includes(result.stderr, 'docs/a.md: AGENTS.md has no line with "Read the docs."');
  });

  test('found takes an answer fixed after a refusal, with the command the refusal gave', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    const refused = await c.found({ 'AGENTS.md': [{ ...A, quote: 'Read the docs.' }] });
    includes(refused.stderr, `Fix it, then hand it in again with \`review --run ${c.runDir} found\`.`);
    const fixed = await c.found({ 'AGENTS.md': [A] });
    assert.equal(fixed.status, 0, fixed.stderr);
    includes(fixed.stdout, `1 new doc. Run \`review --run ${c.runDir} read\` for the next docs.`);
  });

  test('says every doc is read after the last answer, and next names a finder for each unit', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'context-review.json': '{"steps": {"finders": {"unitChars": 1}}}\n' });
    await c.step('read');
    await c.found({ 'AGENTS.md': [A] });
    await c.step('read');
    const last = await c.found({ 'docs/a.md': [] });
    assert.equal(last.status, 0, last.stderr);
    includes(
      last.stdout,
      'Every doc found has been read: 2 docs. Tell whoever started you that the docs are picked, and stop.',
    );
    const next = (await c.step('next')).stdout;
    includes(next, 'The docs are picked, in 2 units.');
    includes(next, `  finder 0, AGENTS.md: Run \`review --run ${c.runDir} brief finder 0\``);
    includes(next, `  finder 1, docs/a.md: Run \`review --run ${c.runDir} brief finder 1\``);
  });

  test('refuses to serve or take more once every doc is read', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.pickAll({ 'AGENTS.md': [A] });
    const read = await c.step('read');
    assert.equal(read.status, 1);
    includes(read.stderr, 'Every doc found has been read, so there is nothing more to read.');
    assert.equal((await c.found({ 'AGENTS.md': [] })).status, 1);
  });

  test('next waits on the picker until every doc is read', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    includes((await c.step('next')).stdout, "Waiting on the doc picker, which hasn't read every doc it found yet.");
    assert.equal((await c.step('brief', 'finder', '0')).status, 1);
  });
});

const BOTH = '# Repo\n\nRead `docs/a.md` and `docs/b.md`.\n';
const SKIP_A = { path: 'docs/a.md', quote: 'Read `docs/a.md`', reason: 'Covers releases, and the change has none.' };
const SKIP_B = { path: 'docs/b.md', quote: 'and `docs/b.md`', reason: 'Covers the UI, and the change has none.' };

describe('what the picker leaves out', () => {
  test('found doesnt serve the doc of a pointer the picker didnt follow', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    const result = await c.found({ 'AGENTS.md': [] }, { skipped: { 'AGENTS.md': [SKIP_A] } });
    assert.equal(result.status, 0, result.stderr);
    includes(result.stdout, 'Every doc found has been read: 1 doc.');
  });

  test('found refuses a pointer it didnt follow that has no reason, or breaks the pointer checks', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    const result = await c.found(
      { 'AGENTS.md': [] },
      {
        skipped: {
          'AGENTS.md': [
            { ...SKIP_A, reason: ' ' },
            { ...SKIP_A, path: 'docs/b.md', quote: 'See b.' },
          ],
        },
      },
    );
    assert.equal(result.status, 1);
    includes(result.stderr, 'docs/a.md: give the reason you didnt follow this pointer');
    includes(result.stderr, 'docs/b.md: AGENTS.md has no line with "See b."');
  });

  test('read serves a doc the picker found by searching', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    await c.found({ 'AGENTS.md': [A] }, { searched: [{ path: 'docs/b.md', reason: 'Names src/app.py.' }] });
    const read = (await c.step('read')).stdout;
    includes(read, 'Doc 2 of 3 found so far: docs/a.md');
    includes(read, 'Doc 3 of 3 found so far: docs/b.md');
  });

  test('found refuses a doc found by searching that isnt a doc it can serve, or has no reason', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    const result = await c.found(
      { 'AGENTS.md': [A] },
      {
        searched: [
          { path: 'src/app.py', reason: 'Changed.' },
          { path: 'AGENTS.md', reason: 'The rules.' },
          { path: 'docs/b.md', reason: '' },
        ],
      },
    );
    assert.equal(result.status, 1);
    includes(result.stderr, 'src/app.py is not a Markdown file git would commit');
    includes(result.stderr, 'AGENTS.md is an instruction file, which the review reads already');
    includes(result.stderr, 'docs/b.md: give the reason this doc might apply');
  });

  test('next lists each pointer the picker didnt follow, with its reason, unless it read that doc anyway', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'AGENTS.md': BOTH });
    await c.step('read');
    await c.found(
      { 'AGENTS.md': [] },
      { skipped: { 'AGENTS.md': [SKIP_A, SKIP_B] }, searched: [{ path: 'docs/b.md', reason: 'Names src/app.py.' }] },
    );
    await c.step('read');
    await c.found({ 'docs/b.md': [] });
    const next = (await c.step('next')).stdout;
    includes(
      next,
      "The picker didn't follow 1 pointer, so no finder checks its doc:\n" +
        '  docs/a.md, from AGENTS.md: Covers releases, and the change has none.\n',
    );
    assert.doesNotMatch(next, /docs\/b\.md, from/);
  });

  test('next says nothing of pointers when the picker followed every one', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.pickAll({ 'AGENTS.md': [A] });
    assert.doesNotMatch((await c.step('next')).stdout, /didn't follow/);
  });

  test('the uncovered finder searches the docs of pointers the picker didnt follow too', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    await c.step('read');
    await c.found({ 'AGENTS.md': [] }, { skipped: { 'AGENTS.md': [SKIP_A] } });
    await c.step('next');
    const brief = (await c.step('brief', 'uncovered')).stdout;
    includes(brief, '- `AGENTS.md`\n- `docs/a.md`\n');
  });
});
