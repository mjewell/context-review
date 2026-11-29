import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { includes } from './expect.ts';
import { StartedCase, WizardCase } from './review_wizard_case.ts';

describe('finder commands', () => {
  test('next names each finder as the agent it starts', async (t) => {
    const c = await WizardCase.make(t);
    const out = await c.init();
    includes(out, `finder 0, AGENTS.md: Run \`${c.command('brief', 'finder', '0')}\``);
    includes(out, `finder 2, docs/prose.md: Run \`${c.command('brief', 'finder', '2')}\``);
    includes(out, `the uncovered finder: Run \`${c.command('brief', 'uncovered')}\``);
    assert.doesNotMatch(out, /brief \d/);
  });

  test("a finder's brief names each doc by its path, and its answer file and submit by the finder", async (t) => {
    const c = await StartedCase.make(t);
    const brief = (await c.step('brief', 'finder', '1')).stdout;
    includes(brief, c.command('doc', 'finder', '1', 'docs/testing.md'));
    includes(brief, c.command('doc', 'finder', '1', 'docs/git.md'));
    includes(brief, c.answerPath('finder-1.json'));
    includes(brief, c.command('submit', 'finder', '1'));
  });

  test("the uncovered finder's brief names its own answer file and submit", async (t) => {
    const c = await StartedCase.make(t);
    const brief = (await c.step('brief', 'uncovered')).stdout;
    includes(brief, c.answerPath('uncovered.json'));
    includes(brief, c.command('submit', 'uncovered'));
  });

  test('refuses a finder named by a bare number', async (t) => {
    const c = await StartedCase.make(t);
    const result = await c.step('brief', '0');
    assert.equal(result.status, 1);
    includes(result.stderr, '0 isnt a finder: name one as next does, such as `finder 0` or `uncovered`.');
  });

  test('refuses a finder the run doesnt have', async (t) => {
    const c = await StartedCase.make(t);
    const result = await c.step('submit', 'finder', '3');
    assert.equal(result.status, 1);
    includes(result.stderr, 'There is no finder 3: next named finders 0 to 2, and the uncovered finder.');
  });
});
