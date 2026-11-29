import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, test } from 'node:test';

import { excludes, exits, includes } from './expect.ts';
import { deviation, StartedCase, WizardCase } from './review_wizard_case.ts';
import { type Result, run, shell } from './scripts.ts';

/** A started run, and what brief prints for one finder. */
class BriefCase extends StartedCase {
  async brief(...finder: string[]): Promise<string> {
    const result = await this.wizard('--run', this.runDir, 'brief', ...finder);
    exits(result, 0);
    return result.stdout;
  }
}

/**
 * brief gives one finder its prompt: the skill's prompt for its kind of finder, with the commands that read its docs
 * and the change, and where its answer goes.
 */
describe('brief', () => {
  test('names the repo the finders read, whatever folder they start in', async (t) => {
    const c = await BriefCase.make(t);
    const checkedOut = `The change's head is checked out at \`${fs.realpathSync(c.repo)}\``;
    includes(await c.brief('finder', '1'), checkedOut);
    includes(await c.brief('uncovered'), checkedOut);
    excludes(await c.brief('finder', '1'), 'current folder');
    excludes(await c.brief('uncovered'), 'current folder');
  });

  test('names each of a units docs with the command that reads it', async (t) => {
    const c = await BriefCase.make(t);
    const brief = await c.brief('finder', '1');

    assert.ok(brief.startsWith("You're checking one unit of a context review."), brief.slice(0, 80));
    includes(
      brief,
      `- \`docs/testing.md\`: run \`${c.command('doc', 'finder', '1', 'docs/testing.md')}\`\n` +
        `- \`docs/git.md\`: run \`${c.command('doc', 'finder', '1', 'docs/git.md')}\`\n`,
    );
    excludes(brief, 'prose.md');
    includes(
      brief,
      'Read each doc only through its command, so the review knows it was read, and read every page of a long doc.',
    );
    includes(brief, `\`${c.command('files')}\``);
    includes(brief, `\`${c.command('diff', '<path>')}\``);
    includes(
      brief,
      'Run each command exactly as it is printed here, one per Bash call, with no variables, `cd` or ' +
        '`&&` around it.',
    );
    includes(brief, 'Read the code at the head there.');
    excludes(brief, 'Grep');
    includes(
      brief,
      `Write your answer as JSON to \`${c.answerPath('finder-1.json')}\`, with your tool for writing ` +
        'files, not the shell. Then run exactly this command, and do what it prints:\n\n' +
        `${c.command('submit', 'finder', '1')}\n\n` +
        'Your answer must fit this JSON Schema:\n\n{\n "type": "object",',
    );
    includes(brief, '"take"');
    for (const placeholder of ['{diff}', '{log}', '{docs}']) excludes(brief, placeholder);
  });

  test('gives the uncovered finder every units docs to search', async (t) => {
    const c = await BriefCase.make(t);
    const brief = await c.brief('uncovered');

    assert.ok(
      brief.startsWith("You're looking for the choices a change makes that no rule covers"),
      brief.slice(0, 80),
    );
    includes(brief, '- `AGENTS.md`\n- `docs/testing.md`\n- `docs/git.md`\n- `docs/prose.md`\n');
    excludes(brief, c.command('doc'));
    includes(brief, 'Each choice is one finding of kind `uncovered choice`');
    includes(brief, `\`${c.answerPath('uncovered.json')}\``);
    includes(brief, `\n\n${c.command('submit', 'uncovered')}\n\n`);
  });

  test('refuses a finder next didnt name', async (t) => {
    const c = await BriefCase.make(t);
    const result = await c.wizard('--run', c.runDir, 'brief', 'finder', '3');

    exits(result, 1);
    includes(result.stderr, 'There is no finder 3: next named finders 0 to 2, and the uncovered finder.');
  });
});

/** A started run whose docs/testing.md is three pages long, so it's a unit of its own: unit 1. */
class LongDocCase extends WizardCase {
  protected override async setUp(): Promise<void> {
    await super.setUp();
    this.commit('Lengthen the testing doc', {
      'docs/testing.md': `# Testing\n\n${`${'Test behavior. '.repeat(100)}\n`.repeat(30)}`,
    });
    await this.init();
  }

  step(...args: string[]): Promise<Result> {
    return this.wizard('--run', this.runDir, ...args);
  }

  submit(): Promise<Result> {
    fs.writeFileSync(this.answerPath('finder-1.json'), JSON.stringify({ findings: [] }));
    return this.step('submit', 'finder', '1');
  }
}

/** doc prints one of a unit's docs, as the file is at the head. */
describe('doc', () => {
  test('prints the doc a finders brief names, by its path', async (t) => {
    const c = await StartedCase.make(t);
    const result = await c.step('doc', 'finder', '1', 'docs/git.md');

    exits(result, 0);
    assert.equal(result.stdout, '# Git\n\nSmall commits.\n');
  });

  test('prints a doc longer than a page in pages', async (t) => {
    const c = await LongDocCase.make(t);
    const first = await c.step('doc', 'finder', '1', 'docs/testing.md');
    const last = await c.step('doc', 'finder', '1', 'docs/testing.md', '3');

    exits(first, 0);
    assert.ok(first.stdout.startsWith('# Testing\n\nTest behavior.'), first.stdout.slice(0, 40));
    assert.ok(first.stdout.endsWith('\n(page 1 of 3: run it again with page 2 for more)\n'), first.stdout.slice(-80));
    assert.ok(last.stdout.endsWith('\n(page 3 of 3)\n'), last.stdout.slice(-80));
  });

  test('counts a doc read only once every page of it is printed', async (t) => {
    const c = await LongDocCase.make(t);
    await c.step('doc', 'finder', '1', 'docs/testing.md');
    await c.step('doc', 'finder', '1', 'docs/testing.md', '3');
    const refused = await c.submit();

    exits(refused, 1);
    includes(
      refused.stderr,
      `you didn't read docs/testing.md through \`${c.command('doc', 'finder', '1', 'docs/testing.md', '2')}\``,
    );
    await c.step('doc', 'finder', '1', 'docs/testing.md', '2');
    exits(await c.submit(), 0);
  });

  test('refuses a path that isnt one of the finders docs', async (t) => {
    const c = await StartedCase.make(t);
    const result = await c.step('doc', 'finder', '1', 'docs/prose.md');

    exits(result, 1);
    includes(result.stderr, "docs/prose.md isnt one of finder 1's docs: run each doc command its brief lists.");
  });

  test('refuses the uncovered finder which reads docs with its own tools', async (t) => {
    const c = await StartedCase.make(t);
    const result = await c.step('doc', 'uncovered', '1', '1');

    exits(result, 1);
    includes(
      result.stderr,
      `The uncovered finder has no docs to read through doc: search them in the repo at ${fs.realpathSync(c.repo)}.`,
    );
  });
});

/**
 * The submit command a brief prints works as written, run through a shell, once the answer is where the brief says
 * to write it.
 */
describe('commands run through a shell', () => {
  test('the briefs submit command takes the answer the brief named through bash', async (t) => {
    const c = await WizardCase.make(t);
    const launcher = shell('review/wizard');
    const init = await c.wizard('init', '--base', c.base, '--head', 'HEAD', '--command', launcher);
    exits(init, 0);
    const bash = (line: string) => run(['bash', '-c', line], { cwd: c.repo, env: c.env });
    const pickerBrief = (await bash(/Run `(.+ brief picker)`/.exec(init.stdout)![1]!)).stdout;
    const readDoc = /Then run `(.+ read)`\. It serves/.exec(pickerBrief)![1]!;
    const handIn = /Then run `(.+ found)`/.exec(pickerBrief)![1]!;
    const foundFile = /Write your answer as JSON to `(.+?)`/.exec(pickerBrief)![1]!;
    for (let done = false; !done; ) {
      const served = (await bash(readDoc)).stdout;
      const answers = [...served.matchAll(/^Doc \d+ of \d+ found so far: (.+)$/gm)].map(([, doc]) => ({
        doc,
        docs: doc === 'AGENTS.md' ? [{ path: 'docs/testing.md', quote: 'testing' }] : [],
        skipped: [],
      }));
      fs.writeFileSync(foundFile, JSON.stringify({ answers, searched: [] }));
      const taken = await bash(handIn);
      exits(taken, 0);
      done = taken.stdout.startsWith('Every doc found has been read');
    }
    const next = (await bash(/run `(.+ next)`/.exec(init.stdout)![1]!)).stdout;
    const brief = /Run `(.+ brief uncovered)` and follow what it says\.\nWhen all/.exec(next)![1]!;
    const text = (await run(['bash', '-c', brief], { cwd: c.repo, env: c.env })).stdout;
    const submit = /\n\n(.+ submit uncovered)\n/.exec(text)![1]!;
    const answer = /Write your answer as JSON to `(.+?)`/.exec(text)![1]!;
    fs.writeFileSync(
      answer,
      JSON.stringify({ findings: [{ ...deviation('Quote "{this}"'), kind: 'uncovered choice', rules: [] }] }),
    );

    const submitted = await run(['bash', '-c', submit], { cwd: c.repo, env: c.env });

    exits(submitted, 0);
    includes(submitted.stdout, "The uncovered finder's answer is in, with 1 finding.");
  });
});
