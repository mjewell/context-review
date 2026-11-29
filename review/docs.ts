/**
 * What a script knows about a repo's docs: the Markdown files git would commit, which of them are instruction files,
 * and whether the doc picker's picks name real files and quote real text. Which docs an agent would read is the doc
 * picker's judgement, so nothing here decides it.
 */
import fs from 'node:fs';
import path from 'node:path';

import { git } from './change.ts';

const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];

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
  const lines = fs.readFileSync(path.join(root, from), 'utf8').split('\n');
  return pointers.flatMap((pointer) => {
    const wrong = pathError(pointer.path, files, instructions);
    if (wrong) return [wrong];
    if (!pointer.quote || !lines.some((line) => line.includes(pointer.quote))) {
      return [`${pointer.path}: ${from} has no line with ${JSON.stringify(pointer.quote)}`];
    }
    return [];
  });
}

/** A pointer the doc picker didn't follow, and why: its doc's rules can't govern the change. */
export interface Skipped extends Pointer {
  readonly reason: string;
}

/** What's wrong with each pointer the doc picker didn't follow: what's wrong with any pointer, or a missing reason. */
export function skippedErrors(
  skipped: readonly Skipped[],
  from: string,
  root: string,
  files: readonly string[],
  instructions: readonly string[],
): string[] {
  return [
    ...pointerErrors(skipped, from, root, files, instructions),
    ...skipped
      .filter((pointer) => !pointer.reason.trim())
      .map((pointer) => `${pointer.path}: give the reason you didnt follow this pointer`),
  ];
}

/** A doc the doc picker found by searching rather than by a pointer, and why its rules might govern the change. */
export interface Searched {
  readonly path: string;
  readonly reason: string;
}

/**
 * What the doc picker found from one doc it read: the pointers it followed and the ones it didn't. The first doc of each
 * batch read served also holds the docs the picker found by searching while it answered for that batch, and the rest
 * hold none, so each search is kept once.
 */
export interface FoundAnswer {
  readonly docs: readonly Pointer[];
  readonly skipped: readonly Skipped[];
  readonly searched: readonly Searched[];
}

/** What's wrong with each doc the doc picker found by searching: it must be a doc it could point to, with a reason. */
export function searchedErrors(
  searched: readonly Searched[],
  files: readonly string[],
  instructions: readonly string[],
): string[] {
  return searched.flatMap((doc) => {
    const wrong = pathError(doc.path, files, instructions);
    if (wrong) return [wrong];
    return doc.reason.trim() ? [] : [`${doc.path}: give the reason this doc might apply`];
  });
}

/** Why a path can't be a doc the picker names: an instruction file, or not a Markdown file git would commit. */
function pathError(doc: string, files: readonly string[], instructions: readonly string[]): string | undefined {
  if (instructions.includes(doc)) return `${doc} is an instruction file, which the review reads already`;
  if (!files.includes(doc)) return `${doc} is not a Markdown file git would commit`;
  return undefined;
}
