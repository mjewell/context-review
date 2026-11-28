/**
 * The review's units: the walk's docs, in the order it reached them, split so that no finder reads more of them than
 * the repo's unitChars. Docs reached from the same pointer are next to each other in the walk, so related docs mostly
 * share a unit. A doc is never split, since a finder reads each doc whole and submit checks each one was read.
 */
import fs from 'node:fs';
import path from 'node:path';

import { exists } from '../src/paths.ts';
import { Refused } from './change.ts';
import { errors, type Schema } from './schema.ts';
import type { Doc } from './walk.ts';

/** The repo's settings for the review, in its root. A local review and CI read the same file, so they split alike. */
export const CONFIG = 'context-review.json';

// About 7,500 tokens of docs, which keeps the number of units near what one unit per pack gave.
const DEFAULT_UNIT_CHARS = 30_000;

const CONFIG_SCHEMA: Schema = {
  type: 'object',
  properties: { unitChars: { type: 'integer', description: 'the most characters of docs one finder reads' } },
  additionalProperties: false,
};

/** The most characters of docs one finder reads: the repo's unitChars, or the default when it sets none. */
export function unitChars(root: string): number {
  const file = path.join(root, CONFIG);
  if (!exists(file)) return DEFAULT_UNIT_CHARS;
  const stop = (problem: string) => new Refused(`Stop, and show the user this: ${CONFIG} ${problem}`);
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw stop(`isn't JSON: ${(error as Error).message}.`);
  }
  const broken = errors(value, CONFIG_SCHEMA);
  if (broken.length) throw stop(`breaks its schema:\n${broken.map((line) => `  ${line}\n`).join('')}`.trimEnd());
  const chars = (value as { unitChars?: number }).unitChars;
  if (chars === undefined) return DEFAULT_UNIT_CHARS;
  if (chars < 1) {
    throw new Refused(
      `Stop, and show the user this: ${CONFIG}'s unitChars is ${chars}, but it must be a whole number above 0: the ` +
        'most characters of docs one finder reads.',
    );
  }
  return chars;
}

/** The docs' paths split into units, each starting a new one when the next doc would take it over budget. */
export function packed(docs: readonly Doc[], root: string, budget: number): string[][] {
  const units: string[][] = [];
  let size = 0;
  for (const doc of docs) {
    const chars = fs.readFileSync(path.join(root, doc.path), 'utf8').length;
    const last = units[units.length - 1];
    if (last && size + chars <= budget) {
      last.push(doc.path);
      size += chars;
    } else {
      units.push([doc.path]);
      size = chars;
    }
  }
  return units;
}
