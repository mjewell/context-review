import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { includes } from './expect.ts';
import { StartedCase, WizardCase } from './review_wizard_case.ts';

describe('finder commands', () => {
  test('next names each finder by its role', async (t) => {
    const c = await WizardCase.make(t);
    const out = await c.init();
    includes(out, `unit 0, AGENTS.md: Run \`${c.command('brief', 'unit', '0')}\``);
    includes(out, `unit 2, docs/prose.md: Run \`${c.command('brief', 'unit', '2')}\``);
    includes(out, `the uncovered finder: Run \`${c.command('brief', 'uncovered')}\``);
    assert.doesNotMatch(out, /brief \d/);
  });

  test("a unit's brief names its docs, its answer file and its submit by the unit", async (t) => {
    const c = await StartedCase.make(t);
    const brief = (await c.step('brief', 'unit', '1')).stdout;
    includes(brief, c.command('doc', 'unit', '1', '1'));
    includes(brief, c.answerPath('unit-1.json'));
    includes(brief, c.command('submit', 'unit', '1'));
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
    includes(result.stderr, '0 isnt a finder: name one as next does, such as `unit 0` or `uncovered`.');
  });

  test('refuses a unit the run doesnt have', async (t) => {
    const c = await StartedCase.make(t);
    const result = await c.step('submit', 'unit', '3');
    assert.equal(result.status, 1);
    includes(result.stderr, 'There is no unit 3: next named units 0 to 2.');
  });
});
