/**
 * What the wizard's steps share: printing what to do next, reading a page an agent named, and taking an answer an agent
 * wrote to file once it fits its schema.
 */
import fs from 'node:fs';

import { exists } from '../src/paths.ts';
import { repr } from '../src/pystr.ts';
import { Refused } from './change.ts';
import { errors, type Schema } from './schema.ts';

export function print(text: string, end = '\n'): void {
  process.stdout.write(text + end);
}

/** The page a step's argument names, from 1. */
export function page(text: string): number {
  if (!/^\d+$/.test(text) || Number(text) < 1) throw new Refused(`${repr(text)} isn't a page: pages count from 1.`);
  return Number(text);
}

/**
 * The text of the answer an agent wrote to file, the file its brief named, once it's JSON in the schema's shape. The
 * answer can't be in the command itself: Claude Code refuses a command with a brace before a quote, which every JSON
 * object starts with.
 */
export function answer(noun: string, file: string, submit: string, shape: Schema, verb = 'submit'): string {
  const it = noun === 'groups' ? 'them' : 'it';
  const again = `then ${verb} ${it} again with \`${submit}\``;
  if (!exists(file)) {
    throw new Refused(
      `Not taken: there is no ${noun} at ${file}. Write ${it} there as JSON, with your tool for writing ` +
        `files, ${again}.`,
    );
  }
  const text = fs.readFileSync(file, 'utf8');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Refused(`Not taken: your ${noun} isn't JSON: ${(error as Error).message}. Fix ${it}, ${again}.`);
  }
  const broken = errors(value, shape);
  if (broken.length) {
    throw new Refused(
      `Not taken: your ${noun} breaks the schema:\n${broken.map((line) => `  ${line}\n`).join('')}Fix ${it}, ${again}.`,
    );
  }
  return text;
}
