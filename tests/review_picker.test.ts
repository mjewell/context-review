import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { includes } from './expect.ts';
import { GitCase, withoutGit } from './git_case.ts';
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

  /** The doc picker's picks, written where its brief says, then submitted. */
  pick(docs: readonly unknown[]): Promise<Result> {
    const answers = path.join(this.env.TMPDIR!, 'context-review-answers', path.basename(this.runDir));
    fs.writeFileSync(path.join(answers, 'picks.json'), JSON.stringify({ docs }));
    return this.step('submit', 'picker');
  }
}

const A = { path: 'docs/a.md', from: 'AGENTS.md', quote: 'Read `docs/a.md` before you start.' };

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

  test('the brief lists the instruction files, where to write the picks, and how to submit them', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'server/CLAUDE.md': '# Server\n' });
    const brief = (await c.step('brief', 'picker')).stdout;
    includes(brief, '- `AGENTS.md`\n- `server/CLAUDE.md`\n');
    includes(brief, path.join('context-review-answers', path.basename(c.runDir), 'picks.json'));
    includes(brief, `review --run ${c.runDir} submit picker`);
  });

  test('next waits on the picker until its picks are in', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    includes((await c.step('next')).stdout, "Waiting on the doc picker, whose picks aren't in yet.");
    assert.equal((await c.step('brief', '0')).status, 1);
  });

  test('takes the picks, and next names a finder for each unit after the instruction files', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'context-review.json': '{"steps": {"finders": {"unitChars": 1}}}\n' });
    const taken = await c.pick([A]);
    assert.equal(taken.status, 0, taken.stderr);
    includes(taken.stdout, 'The picks are in, with 1 doc.');
    const next = (await c.step('next')).stdout;
    includes(next, 'Start these 3 subagents now');
    includes(next, `  unit 0, AGENTS.md: Run \`review --run ${c.runDir} brief 0\``);
    includes(next, `  unit 1, docs/a.md: Run \`review --run ${c.runDir} brief 1\``);
    includes(next, '  the uncovered finder: ');
  });

  test('takes a pick that a pick points to', async (t) => {
    const c = await PickerCase.make(t);
    await c.start({ 'docs/a.md': 'See `b.md`.\n' });
    const result = await c.pick([A, { path: 'docs/b.md', from: 'docs/a.md', quote: 'See `b.md`.' }]);
    assert.equal(result.status, 0, result.stderr);
  });

  test('refuses picks that arent markdown files git would commit, or are instruction files', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const result = await c.pick([
      { ...A, path: 'docs/gone.md' },
      { ...A, path: 'src/app.py' },
      { ...A, path: 'AGENTS.md' },
    ]);
    assert.equal(result.status, 1);
    includes(result.stderr, 'docs/gone.md is not a Markdown file git would commit');
    includes(result.stderr, 'src/app.py is not a Markdown file git would commit');
    includes(result.stderr, 'AGENTS.md is an instruction file, which the review reads already');
  });

  test('refuses a quote that isnt in its doc, and a doc that isnt picked', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const result = await c.pick([
      { ...A, quote: 'Read the docs.' },
      { path: 'docs/b.md', from: 'docs/c.md', quote: 'B' },
    ]);
    assert.equal(result.status, 1);
    includes(result.stderr, 'docs/a.md: AGENTS.md has no line with "Read the docs."');
    includes(result.stderr, 'docs/b.md: docs/c.md is neither an instruction file nor one of your picks');
  });

  test('takes the picks fixed after a refusal, with the command the refusal gave', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    const refused = await c.pick([{ ...A, quote: 'Read the docs.' }]);
    assert.equal(refused.status, 1);
    includes(refused.stderr, `Fix them, then submit them again with \`review --run ${c.runDir} submit picker\`.`);
    const fixed = await c.pick([A]);
    assert.equal(fixed.status, 0, fixed.stderr);
    includes((await c.step('next')).stdout, 'The docs are picked, in 1 unit.');
  });

  test('refuses picks once they are in', async (t) => {
    const c = await PickerCase.make(t);
    await c.start();
    assert.equal((await c.pick([A])).status, 0);
    const again = await c.pick([A]);
    assert.equal(again.status, 1);
    includes(again.stderr, "Not taken: the picks are in, so they can't change.");
  });
});
