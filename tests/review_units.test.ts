import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';

import { GitCase, withoutGit } from './git_case.ts';
import { pickAll } from './review_wizard_case.ts';
import { command, type Result, run } from './scripts.ts';
import { tempDir } from './temp.ts';

/**
 * A repo with docs in its base commit and a change on top, which init starts a review of. The doc picker picks every
 * Markdown file but the instruction files, each quoting its path in AGENTS.md, and next names the finders.
 */
class UnitsCase extends GitCase {
  async init(files: Readonly<Record<string, string>>): Promise<Result> {
    this.commit('Add the docs', files);
    const base = this.git('rev-parse', 'HEAD');
    this.commit('Change the app', { 'src/app.py': 'x = 2\n' });
    const env = withoutGit({ TMPDIR: tempDir(this.t, 'context-review-runs-') });
    const wizard = (...args: string[]) => run([...command('review/wizard'), ...args], { cwd: this.repo, env });
    const started = await wizard('init', '--base', base, '--head', 'HEAD', '--command', 'review');
    if (started.status !== 0) return started;
    const runDir = /review --run (\S+) /.exec(started.stdout)![1]!;
    const docs = Object.keys(files)
      .filter((file) => file.endsWith('.md') && !/(^|\/)(AGENTS|CLAUDE)\.md$/.test(file))
      .map((file) => ({ path: file, quote: file }));
    const answer = path.join(env.TMPDIR!, 'context-review-answers', path.basename(runDir), 'found.json');
    await pickAll((...args) => wizard('--run', runDir, ...args), answer, { 'AGENTS.md': docs });
    return wizard('--run', runDir, 'next');
  }
}

/** The labels init gives the finders, in order, such as "finder 0, AGENTS.md". */
function labels(result: Result): string[] {
  assert.equal(result.status, 0, result.stderr);
  return [...result.stdout.matchAll(/^ {2}(.+?): Run /gm)].map((m) => m[1]!);
}

const AGENTS = 'Read `docs/a.md` and `docs/b.md`.\n';

describe('units', () => {
  test('puts every doc in one unit when they fit the default budget', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({ 'AGENTS.md': AGENTS, 'docs/a.md': 'A.\n', 'docs/b.md': 'B.\n' });
    assert.deepEqual(labels(result), ['finder 0, 3 docs', 'the uncovered finder']);
  });

  test('the default budget holds 60,000 characters of docs', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'AGENTS.md': 'Read `docs/a.md`, `docs/b.md` and `docs/c.md`.\n',
      'docs/a.md': `${'a'.repeat(25_000)}\n`,
      'docs/b.md': `${'b'.repeat(25_000)}\n`,
      'docs/c.md': `${'c'.repeat(15_000)}\n`,
    });
    assert.deepEqual(labels(result), ['finder 0, 3 docs', 'finder 1, docs/c.md', 'the uncovered finder']);
  });

  test('starts a new unit when the next doc would go over unitChars', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"steps": {"finders": {"unitChars": 50}}}\n',
      'AGENTS.md': AGENTS,
      'docs/a.md': 'A.\n',
      'docs/b.md': `${'b'.repeat(20)}\n`,
    });
    // AGENTS.md is 34 characters, and docs/a.md 3 more, so docs/b.md's 21 would go over 50.
    assert.deepEqual(labels(result), ['finder 0, 2 docs', 'finder 1, docs/b.md', 'the uncovered finder']);
  });

  test('gives a doc bigger than unitChars a unit of its own', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"steps": {"finders": {"unitChars": 50}}}\n',
      'AGENTS.md': AGENTS,
      'docs/a.md': `${'a'.repeat(80)}\n`,
      'docs/b.md': 'B.\n',
    });
    assert.deepEqual(labels(result), [
      'finder 0, AGENTS.md',
      'finder 1, docs/a.md',
      'finder 2, docs/b.md',
      'the uncovered finder',
    ]);
  });

  test('puts the instruction files first, the root then nested, then the picks', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"steps": {"finders": {"unitChars": 1}}}\n',
      'AGENTS.md': 'Names are in `GLOSSARY.md`.\n',
      'GLOSSARY.md': '# Glossary\n',
      'server/AGENTS.md': '# Server\n',
    });
    assert.deepEqual(labels(result), [
      'finder 0, AGENTS.md',
      'finder 1, server/AGENTS.md',
      'finder 2, GLOSSARY.md',
      'the uncovered finder',
    ]);
  });

  test('refuses a repo with no instruction file, since it gives agents no docs to check against', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({ 'README.md': '# Repo\n' });
    assert.equal(result.status, 1);
    assert.equal(
      result.stderr,
      'Stop, and show the user this: the repo has no AGENTS.md or CLAUDE.md, so the review has no docs to check the ' +
        'change against.\n',
    );
  });

  test('refuses a context-review.json whose unitChars isnt a whole number above 0', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"steps": {"finders": {"unitChars": 0}}}\n',
      'AGENTS.md': '# Repo\n',
    });
    assert.equal(result.status, 1);
    assert.equal(
      result.stderr,
      'Stop, and show the user this: context-review.json sets steps.finders.unitChars to 0, but it must be a whole number ' +
        'above 0: the most characters of docs one finder reads.\n',
    );
  });
});
