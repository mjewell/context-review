/**
 * The repo and runs the wizard's tests share: a change against two packs' tables, and helpers that run its steps as
 * an agent would.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { GitCase, withoutGit } from './git_case.ts';
import { command, type Result, run } from './scripts.ts';
import { tempDir } from './temp.ts';

// The block as a sync writes it, so the CLI's check that it wasn't edited passes.
const BODY = `## Context

| When | Read |
|---|---|
| Writing tests | \`docs/testing.md\` |
| Committing | \`docs/git.md\` |

## style context

| When | Read |
|---|---|
| Writing prose | \`docs/prose.md\` |
`;
const AGENTS =
  `# Repo\n\n<!-- context-packs:start -->\n${BODY}` +
  `<!-- context-packs:end sha256:${createHash('sha256').update(BODY).digest('hex').slice(0, 12)} -->\n`;
const DOCS = {
  // A budget that splits the docs where the two packs' tables do: the instruction file, docs/testing.md and
  // docs/git.md at 26 and 22 characters, then docs/prose.md at 26.
  'context-review.json': '{"steps": {"finders": {"unitChars": 50}}}\n',
  'docs/testing.md': '# Testing\n\nTest behavior.\n',
  'docs/git.md': '# Git\n\nSmall commits.\n',
  'docs/prose.md': '# Prose\n\nShort sentences.\n',
};

/**
 * A repo whose instruction file has two packs' tables, and a unitChars that splits their docs into two units after the
 * instruction file's, and a change on top of its base that edits one file and adds another. The wizard runs in it the way an agent runs
 * it, as a command.
 */
export class WizardCase extends GitCase {
  head!: string;
  env!: NodeJS.ProcessEnv;
  runDir = '';

  protected override async setUp(): Promise<void> {
    await super.setUp();
    this.commit('Add the packs and the app', { 'AGENTS.md': AGENTS, ...DOCS, 'src/app.py': 'x = 1\n' });
    this.base = this.git('rev-parse', 'HEAD');
    this.head = this.commit('Change the app', { 'src/app.py': 'x = 2\n', 'tests/test_app.py': 'assert True\n' });
    this.env = withoutGit({ TMPDIR: tempDir(this.t, 'context-review-runs-') });
  }

  wizard(...args: string[]): Promise<Result> {
    return run([...command('review/wizard'), ...args], { cwd: this.repo, env: this.env });
  }

  /**
   * What init printed, then what next printed once the doc picker picked the three docs the tables name. The run folder
   * init made is in every command it prints.
   */
  async init(): Promise<string> {
    const result = await this.wizard('init', '--base', this.base, '--head', 'HEAD', '--command', 'review');
    assert.equal(result.status, 0, result.stderr);
    this.runDir = /review --run (\S+) /.exec(result.stdout)![1]!;
    const docs = ['docs/testing.md', 'docs/git.md', 'docs/prose.md'].map((doc) => ({ path: doc, quote: `\`${doc}\`` }));
    await pickAll((...args) => this.wizard('--run', this.runDir, ...args), this.answerPath('found.json'), {
      'AGENTS.md': docs,
    });
    const next = await this.wizard('--run', this.runDir, 'next');
    assert.equal(next.status, 0, next.stderr);
    return `${result.stdout}${next.stdout}`;
  }

  /** A command as the wizard prints it for this run. */
  command(...args: string[]): string {
    return ['review', '--run', this.runDir, ...args].join(' ');
  }

  /** Where an agent writes one of this run's answers, such as finder-1.json or uncovered.json. */
  answerPath(name: string): string {
    return path.join(this.env.TMPDIR!, 'context-review-answers', path.basename(this.runDir), name);
  }
}

/** A doc the doc picker reports: its path, and the text in the doc it read that points there. */
export interface Pointer {
  readonly path: string;
  readonly quote: string;
}

/**
 * The doc picker's loop, run through step: read each doc the wizard serves, and hand in the pointers given for its path,
 * or none, until the wizard says every doc is read. The docs read, in the order it served them.
 */
export async function pickAll(
  step: (...args: string[]) => Promise<Result>,
  answer: string,
  pointers: Readonly<Record<string, readonly Pointer[]>>,
): Promise<string[]> {
  const read: string[] = [];
  for (;;) {
    const served = await step('read');
    assert.equal(served.status, 0, served.stderr);
    // A doc longer than a page is served alone, a page at a time.
    for (let more = served.stdout; /run it again with page (\d+) for more\)\n$/.test(more); ) {
      const next = /run it again with page (\d+) for more\)\n$/.exec(more)![1]!;
      more = (await step('read', next)).stdout;
    }
    const docs = [...served.stdout.matchAll(/^Doc \d+ of \d+ found so far: (.+)$/gm)].map((m) => m[1]!);
    read.push(...docs);
    const answers = docs.map((doc) => ({ doc, docs: pointers[doc] ?? [], skipped: [] }));
    fs.writeFileSync(answer, JSON.stringify({ answers, searched: [] }));
    const taken = await step('found');
    assert.equal(taken.status, 0, taken.stderr);
    if (taken.stdout.startsWith('Every doc found has been read')) return read;
  }
}

/** A run init started. */
export class StartedCase extends WizardCase {
  protected override async setUp(): Promise<void> {
    await super.setUp();
    await this.init();
  }

  /** A step of this run: what it printed, and what it printed as an error, with its exit code. */
  step(...args: string[]): Promise<Result> {
    return this.wizard('--run', this.runDir, ...args);
  }

  /** The merging agent's groups, written where its brief says, then submitted. */
  submitGroups(groups: readonly unknown[]): Promise<Result> {
    fs.writeFileSync(this.answerPath('groups.json'), JSON.stringify({ groups }));
    return this.step('submit-groups');
  }
}

export function deviation(headline = 'Tests reach into a private helper', file = 'tests/test_app.py', line = 1) {
  return {
    kind: 'deviation',
    headline,
    rules: [{ file: 'docs/testing.md', quote: 'Test behavior.' }] as unknown[],
    spots: [{ path: file, line, follows: false }] as { path: string; line: unknown; follows: boolean }[],
    deliberate: [] as string[],
    exemplars: [] as unknown[],
    take: 'Test through the public interface.',
  };
}

/** The docs of each unit's finder in this repo, as its brief lists them. */
const UNIT_DOCS = [['AGENTS.md'], ['docs/testing.md', 'docs/git.md'], ['docs/prose.md']];

/** A finder at the end of its brief: it read its docs, writes its answer where the brief says, and submits it. */
export class SubmitCase extends StartedCase {
  /** A finder's answer, by its unit's number or as the uncovered finder, written where its brief says, then submitted. */
  submit(finder: number | 'uncovered', findings: string | readonly unknown[]): Promise<Result> {
    const text = typeof findings === 'string' ? findings : JSON.stringify({ findings });
    fs.writeFileSync(this.answerPath(finder === 'uncovered' ? 'uncovered.json' : `finder-${finder}.json`), text);
    return this.step('submit', ...(finder === 'uncovered' ? ['uncovered'] : ['finder', String(finder)]));
  }

  /** The first count docs of a unit's finder, read by their paths, as its brief lists them. */
  async readDocs(unit: number, count: number): Promise<void> {
    for (const doc of UNIT_DOCS[unit]!.slice(0, count)) {
      const result = await this.step('doc', 'finder', String(unit), doc);
      assert.equal(result.status, 0, result.stderr);
    }
  }

  async submitUnit(unit: number, docs: number, findings: readonly unknown[]): Promise<void> {
    await this.readDocs(unit, docs);
    const result = await this.submit(unit, findings);
    assert.equal(result.status, 0, result.stderr);
  }
}

/** Every finder in: units 0 and 1 with one deviation each, unit 2 with none, and the uncovered finder with one. */
export class MergeCase extends SubmitCase {
  async allIn(): Promise<void> {
    await this.submitUnit(0, 1, [deviation('A')]);
    await this.submitUnit(1, 2, [deviation('B')]);
    await this.submitUnit(2, 1, []);
    assert.equal(
      (await this.submit('uncovered', [{ ...deviation('D'), kind: 'uncovered choice', rules: [] }])).status,
      0,
    );
    assert.equal((await this.step('next')).status, 0);
  }
}

/** A review that's done, with a finding of each kind: unit 0's deviation, unit 1's as a conflict, and the uncovered choice. */
export class DoneCase extends MergeCase {
  protected override async setUp(): Promise<void> {
    await super.setUp();
    await this.allIn();
    const result = await this.submitGroups([
      { ids: ['0:0'], kind: 'deviation', headline: 'Tests reach into a helper', take: 'T' },
      { ids: ['1:0'], kind: 'conflict', headline: 'Two rules on one import', take: 'C' },
      { ids: ['uncovered:0'], kind: 'uncovered choice', headline: 'Where config lives', take: 'U' },
    ]);
    assert.equal(result.status, 0, result.stderr);
  }

  /** The findings the merge built, as the run keeps them. */
  findings(): { kind: string; headline: string }[] {
    return JSON.parse(fs.readFileSync(path.join(this.runDir, 'findings.json'), 'utf8')).findings;
  }
}
