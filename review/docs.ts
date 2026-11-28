/**
 * What a script knows about a repo's docs: the Markdown files git would commit, which of them are instruction files,
 * and whether the doc picker's picks name real files and quote real text. Which docs an agent would read is the doc
 * picker's judgement, so nothing here decides it.
 */
import fs from 'node:fs';
import path from 'node:path';

import { git } from './change.ts';

const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];

/** Why the review reads a doc: an instruction file applies to the paths under its folder, or a doc points to it. */
export type Reason =
  | { readonly kind: 'instructions'; readonly folder: string }
  | { readonly kind: 'pointer'; readonly from: string; readonly quote: string };

/** A doc the review reads, with every reason it does. */
export interface Doc {
  readonly path: string;
  readonly reasons: Reason[];
}

/** A doc the doc picker reports, and the text in the doc it just read that points there, copied from one line. */
export interface Pointer {
  readonly path: string;
  readonly quote: string;
}

/** The Markdown files git would commit: tracked ones, and untracked ones it doesn't ignore, by their path in the repo. */
export function markdownFiles(root: string): string[] {
  return git('-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .split('\0')
    .filter((file) => file.endsWith('.md'))
    .sort();
}

/**
 * Every instruction file, the root's first, then each folder's in path order, with AGENTS.md before CLAUDE.md. A
 * CLAUDE.md linked to the AGENTS.md beside it is the same file, so it's left out.
 */
export function instructionFiles(root: string, files: readonly string[]): string[] {
  const folder = (file: string) => path.posix.dirname(file).replace(/^\.$/, '');
  const seen = new Set<string>();
  return files
    .filter((file) => INSTRUCTION_FILES.includes(path.posix.basename(file)))
    .sort((a, b) => folder(a).localeCompare(folder(b)) || a.localeCompare(b))
    .filter((file) => {
      const real = fs.realpathSync(path.join(root, file));
      if (seen.has(real)) return false;
      seen.add(real);
      return true;
    });
}

/**
 * What's wrong with each pointer the doc picker found in from, the doc it just read, in the words it fixes them from.
 * A pointer must name a Markdown file git would commit that isn't an instruction file, and its quote must be on one
 * line of from. These checks are exact, so they never refuse a right pointer. Whether one was left out isn't checked:
 * that's the picker's judgement.
 */
export function pointerErrors(
  pointers: readonly Pointer[],
  from: string,
  root: string,
  files: readonly string[],
  instructions: readonly string[],
): string[] {
  const known = new Set(files);
  const lines = fs.readFileSync(path.join(root, from), 'utf8').split('\n');
  return pointers.flatMap((pointer) => {
    if (instructions.includes(pointer.path)) {
      return [`${pointer.path} is an instruction file, which the review reads already`];
    }
    if (!known.has(pointer.path)) return [`${pointer.path} is not a Markdown file git would commit`];
    if (!pointer.quote || !lines.some((line) => line.includes(pointer.quote))) {
      return [`${pointer.path}: ${from} has no line with ${JSON.stringify(pointer.quote)}`];
    }
    return [];
  });
}
