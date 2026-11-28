import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { GitCase, withoutGit } from './git_case.ts';
import { command, type Result, run } from './scripts.ts';

/** A git repo whose files the wizard's docs step walks. */
class WalkCase extends GitCase {
  /** What the docs step printed, once it succeeded. */
  async docs(files: Readonly<Record<string, string>>): Promise<string> {
    this.commit('Add the docs', files);
    const result = await this.wizard('docs');
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }

  wizard(...args: string[]): Promise<Result> {
    return run([...command('review/wizard'), ...args], { cwd: this.repo, env: withoutGit({}) });
  }
}

describe('the docs step', () => {
  test('lists the root instruction file for every path', async (t) => {
    const c = await WalkCase.make(t);
    assert.equal(await c.docs({ 'AGENTS.md': '# Repo\n\nBe brief.\n' }), 'AGENTS.md\n  for every path\n');
  });

  test('follows a table row and keeps the row under its heading', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({
      'AGENTS.md': '# Repo\n\n## Context\n\n| When | Read |\n|---|---|\n| Writing tests | `docs/testing.md` |\n',
      'docs/testing.md': '# Testing\n',
    });
    assert.equal(
      out,
      'AGENTS.md\n  for every path\n' +
        'docs/testing.md\n  from AGENTS.md, under "## Context":\n    | Writing tests | `docs/testing.md` |\n',
    );
  });

  test('follows a backticked path in a paragraph and keeps the paragraph', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({
      'AGENTS.md': '# Repo\n\nThe plans are in\n`docs/roadmap.md`; keep it current.\n\nBe brief.\n',
      'docs/roadmap.md': '# Roadmap\n',
    });
    assert.equal(
      out,
      'AGENTS.md\n  for every path\n' +
        'docs/roadmap.md\n  from AGENTS.md, under "# Repo":\n    The plans are in\n    `docs/roadmap.md`; keep it current.\n',
    );
  });

  test('follows a link in a list item and keeps the line that leads into the list', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({
      'AGENTS.md': '# Repo\n\nRead these first:\n\n- [the glossary](GLOSSARY.md) for names\n- Be brief.\n',
      'GLOSSARY.md': '# Glossary\n',
    });
    assert.equal(
      out,
      'AGENTS.md\n  for every path\n' +
        'GLOSSARY.md\n  from AGENTS.md, under "# Repo":\n    Read these first:\n    - [the glossary](GLOSSARY.md) for names\n',
    );
  });

  test('follows an import', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({ 'CLAUDE.md': '@docs/style.md\n', 'docs/style.md': '# Style\n' });
    assert.equal(out, 'CLAUDE.md\n  for every path\ndocs/style.md\n  from CLAUDE.md:\n    @docs/style.md\n');
  });

  test('follows pointers in the docs it reached, and lists each doc once with every reason', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({
      'AGENTS.md': 'Plans are in `docs/a.md`.\n\nNames are in `docs/b.md`.\n',
      'docs/a.md': 'See `b.md` for the names it uses.\n',
      'docs/b.md': '# Names\n',
    });
    assert.equal(
      out,
      'AGENTS.md\n  for every path\n' +
        'docs/a.md\n  from AGENTS.md:\n    Plans are in `docs/a.md`.\n' +
        'docs/b.md\n  from AGENTS.md:\n    Names are in `docs/b.md`.\n' +
        '  from docs/a.md:\n    See `b.md` for the names it uses.\n',
    );
  });

  test('starts from nested instruction files, for the paths under their folder', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({ 'AGENTS.md': '# Repo\n', 'server/AGENTS.md': 'Read `db.md`.\n', 'server/db.md': '#\n' });
    assert.equal(
      out,
      'AGENTS.md\n  for every path\n' +
        'server/AGENTS.md\n  for the paths under server/\n' +
        'server/db.md\n  from server/AGENTS.md:\n    Read `db.md`.\n',
    );
  });

  test('takes no reason from a pointer to an instruction file, which applies by its folder', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({ 'AGENTS.md': 'See `docs/a.md`.\n', 'docs/a.md': 'This syncs into `../AGENTS.md`.\n' });
    assert.equal(out, 'AGENTS.md\n  for every path\ndocs/a.md\n  from AGENTS.md:\n    See `docs/a.md`.\n');
  });

  test('lists a CLAUDE.md linked to the AGENTS.md beside it once', async (t) => {
    const c = await WalkCase.make(t);
    fs.symlinkSync('AGENTS.md', path.join(c.repo, 'CLAUDE.md'));
    c.git('add', 'CLAUDE.md');
    assert.equal(await c.docs({ 'AGENTS.md': '# Repo\n' }), 'AGENTS.md\n  for every path\n');
  });

  test('leaves out paths that dont exist, files that arent markdown, globs, urls and code blocks', async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({
      'AGENTS.md':
        'Missing `docs/gone.md`, code `src/app.ts`, glob `**/SKILL.md`, ' +
        '[a site](https://example.com/x.md).\n\n```\nsee `docs/example.md`\n```\n',
      'src/app.ts': 'x\n',
      'docs/example.md': '# Example\n',
    });
    assert.equal(out, 'AGENTS.md\n  for every path\n');
  });

  test("reads a path from the doc's folder first, then from the repo root", async (t) => {
    const c = await WalkCase.make(t);
    const out = await c.docs({
      'AGENTS.md': 'Start with `docs/guide.md`.\n',
      'docs/guide.md': 'Then `notes.md` and `README.md`.\n',
      'docs/notes.md': '# Notes\n',
      'README.md': '# Readme\n',
    });
    assert.equal(
      out,
      'AGENTS.md\n  for every path\n' +
        'docs/guide.md\n  from AGENTS.md:\n    Start with `docs/guide.md`.\n' +
        'docs/notes.md\n  from docs/guide.md:\n    Then `notes.md` and `README.md`.\n' +
        'README.md\n  from docs/guide.md:\n    Then `notes.md` and `README.md`.\n',
    );
  });
});
