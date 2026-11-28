import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { GitCase, withoutGit } from './git_case.ts';
import { command, type Result, run } from './scripts.ts';
import { tempDir } from './temp.ts';

/** A repo with docs in its base commit and a change on top, which init starts a review of. */
class UnitsCase extends GitCase {
  async init(files: Readonly<Record<string, string>>): Promise<Result> {
    this.commit('Add the docs', files);
    const base = this.git('rev-parse', 'HEAD');
    this.commit('Change the app', { 'src/app.py': 'x = 2\n' });
    return run([...command('review/wizard'), 'init', '--base', base, '--head', 'HEAD', '--command', 'review'], {
      cwd: this.repo,
      env: withoutGit({ TMPDIR: tempDir(this.t, 'context-review-runs-') }),
    });
  }
}

/** The labels init gives the finders, in order, such as "unit 0, AGENTS.md". */
function labels(result: Result): string[] {
  assert.equal(result.status, 0, result.stderr);
  return [...result.stdout.matchAll(/^ {2}(.+?): Run /gm)].map((m) => m[1]!);
}

const AGENTS = 'Read `docs/a.md` and `docs/b.md`.\n';

describe('units from the walk', () => {
  test('puts every doc in one unit when they fit the default budget', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({ 'AGENTS.md': AGENTS, 'docs/a.md': 'A.\n', 'docs/b.md': 'B.\n' });
    assert.deepEqual(labels(result), ['unit 0, 3 docs', 'the uncovered finder']);
  });

  test('starts a new unit when the next doc would go over unitChars', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"unitChars": 50}\n',
      'AGENTS.md': AGENTS,
      'docs/a.md': 'A.\n',
      'docs/b.md': `${'b'.repeat(20)}\n`,
    });
    // AGENTS.md is 34 characters, and docs/a.md 3 more, so docs/b.md's 21 would go over 50.
    assert.deepEqual(labels(result), ['unit 0, 2 docs', 'unit 1, docs/b.md', 'the uncovered finder']);
  });

  test('gives a doc bigger than unitChars a unit of its own', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"unitChars": 50}\n',
      'AGENTS.md': AGENTS,
      'docs/a.md': `${'a'.repeat(80)}\n`,
      'docs/b.md': 'B.\n',
    });
    assert.deepEqual(labels(result), [
      'unit 0, AGENTS.md',
      'unit 1, docs/a.md',
      'unit 2, docs/b.md',
      'the uncovered finder',
    ]);
  });

  test('reviews the docs pointers lead to outside any table, and nested instruction files', async (t) => {
    const c = await UnitsCase.make(t);
    const result = await c.init({
      'context-review.json': '{"unitChars": 1}\n',
      'AGENTS.md': 'Names are in `GLOSSARY.md`.\n',
      'GLOSSARY.md': '# Glossary\n',
      'server/AGENTS.md': '# Server\n',
    });
    assert.deepEqual(labels(result), [
      'unit 0, AGENTS.md',
      'unit 1, server/AGENTS.md',
      'unit 2, GLOSSARY.md',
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
    const result = await c.init({ 'context-review.json': '{"unitChars": 0}\n', 'AGENTS.md': '# Repo\n' });
    assert.equal(result.status, 1);
    assert.equal(
      result.stderr,
      "Stop, and show the user this: context-review.json's unitChars is 0, but it must be a whole number above 0: " +
        'the most characters of docs one finder reads.\n',
    );
  });
});
