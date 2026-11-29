/**
 * The repo's settings for the review, and its units: the instruction files then the doc picker's picks, in that order,
 * split so that no finder reads more of them than the repo's unitChars. The picker lists the docs a pointer leads to
 * after the doc that points, so related docs mostly share a unit. A doc is never split, since a finder reads each doc
 * whole and submit checks each one was read.
 */
import fs from 'node:fs';
import path from 'node:path';

import { exists } from '../src/paths.ts';
import { Refused } from './change.ts';
import { errors, type Schema } from './schema.ts';

/** The repo's settings for the review, in its root. A local review and CI read the same file, so they split alike. */
export const CONFIG = 'context-review.json';

/** The repo's settings, grouped by the step of the review each one changes, each the default when the repo sets none. */
export interface Config {
  readonly steps: {
    readonly picker: {
      /** The model the orchestrator starts the doc picker on, by the name its tool for starting subagents takes. */
      readonly model: string;
    };
    readonly finders: {
      /** The most characters of docs one finder reads. */
      readonly unitChars: number;
    };
  };
}

const DEFAULTS: Config = {
  steps: {
    // In three runs each on two repos, Haiku also picked every skill in a folder the docs named to describe the
    // layout, 32,000 characters that cost a finder more than Haiku saved, and used about twice Sonnet's tokens.
    picker: { model: 'sonnet' },
    // About 15,000 tokens of docs. A finder used about 55,000 tokens before it read a doc, for its prompt, its tools
    // and the diff, so fewer, larger units cost less, and the doc picker leaves out docs that govern other work.
    finders: { unitChars: 60_000 },
  },
};

const CONFIG_SCHEMA: Schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    steps: {
      type: 'object',
      additionalProperties: false,
      properties: {
        picker: {
          type: 'object',
          additionalProperties: false,
          properties: { model: { enum: ['haiku', 'sonnet', 'opus'], description: 'the model the doc picker runs on' } },
        },
        finders: {
          type: 'object',
          additionalProperties: false,
          properties: { unitChars: { type: 'integer', description: 'the most characters of docs one finder reads' } },
        },
      },
    },
  },
};

/** The repo's settings, from its context-review.json, with the defaults for each step and setting it leaves out. */
export function config(root: string): Config {
  const file = path.join(root, CONFIG);
  if (!exists(file)) return DEFAULTS;
  const stop = (problem: string) => new Refused(`Stop, and show the user this: ${CONFIG} ${problem}`);
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw stop(`isn't JSON: ${(error as Error).message}.`);
  }
  const broken = errors(value, CONFIG_SCHEMA);
  if (broken.length) throw stop(`breaks its schema:\n${broken.map((line) => `  ${line}\n`).join('')}`.trimEnd());
  const steps = (value as { steps?: { picker?: object; finders?: object } }).steps ?? {};
  const settings: Config = {
    steps: {
      picker: { ...DEFAULTS.steps.picker, ...steps.picker },
      finders: { ...DEFAULTS.steps.finders, ...steps.finders },
    },
  };
  const chars = settings.steps.finders.unitChars;
  if (chars < 1) {
    throw stop(
      `sets steps.finders.unitChars to ${chars}, but it must be a whole number above 0: the most characters of docs ` +
        'one finder reads.',
    );
  }
  return settings;
}

/** The docs' paths split into units, each starting a new one when the next doc would take it over budget. */
export function packed(docs: readonly string[], root: string, budget: number): string[][] {
  const units: string[][] = [];
  let size = 0;
  for (const doc of docs) {
    const chars = fs.readFileSync(path.join(root, doc), 'utf8').length;
    const last = units[units.length - 1];
    if (last && size + chars <= budget) {
      last.push(doc);
      size += chars;
    } else {
      units.push([doc]);
      size = chars;
    }
  }
  return units;
}
