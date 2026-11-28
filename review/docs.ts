/**
 * What a script knows about a repo's docs: the Markdown files git would commit, which of them are instruction files,
 * and whether the doc picker's picks name real files and quote real text. Which docs an agent would read is the doc
 * picker's judgement, so nothing here decides it.
 */
import fs from 'node:fs';
import path from 'node:path';

import { git } from './change.ts';

const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];

/** One doc the doc picker chose, the doc that points to it, and the text that does, copied from one line. */
export interface Pick {
  readonly path: string;
  readonly from: string;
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
 * What's wrong with each pick, in the words the picker fixes it from. A pick must be a Markdown file git would commit
 * and not an instruction file, and its quote must be on one line of a doc the review reads. These checks are exact, so
 * they never refuse a right pick. Whether a doc was left out isn't checked: that's the picker's judgement.
 */
export function pickErrors(
  picks: readonly Pick[],
  root: string,
  files: readonly string[],
  instructions: readonly string[],
): string[] {
  const known = new Set(files);
  const reads = new Set([...instructions, ...picks.map((pick) => pick.path)]);
  return picks.flatMap((pick) => {
    if (instructions.includes(pick.path))
      return [`${pick.path} is an instruction file, which the review reads already`];
    if (!known.has(pick.path)) return [`${pick.path} is not a Markdown file git would commit`];
    if (!reads.has(pick.from))
      return [`${pick.path}: ${pick.from} is neither an instruction file nor one of your picks`];
    const lines = fs.readFileSync(path.join(root, pick.from), 'utf8').split('\n');
    if (!pick.quote || !lines.some((line) => line.includes(pick.quote))) {
      return [`${pick.path}: ${pick.from} has no line with ${JSON.stringify(pick.quote)}`];
    }
    return [];
  });
}
