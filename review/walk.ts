/**
 * The docs a repo gives its agents: every instruction file, each Markdown file a pointer in one of them leads to, the
 * files pointers in those lead to, and so on. Each doc keeps why an agent would read it: the paths an instruction file
 * applies to, or the text around each pointer that leads to it. A pack's table row is a pointer like any other, and
 * its `when` is part of the text kept around it.
 */
import fs from 'node:fs';
import path from 'node:path';

import { git } from './change.ts';

/** Why an agent would read a doc: an instruction file applies to the paths under its folder, or a pointer leads to it. */
export type Reason =
  | { readonly kind: 'instructions'; readonly folder: string }
  | { readonly kind: 'pointer'; readonly from: string; readonly heading: string; readonly text: string };

export interface Doc {
  readonly path: string;
  readonly reasons: readonly Reason[];
}

/** A path a doc names, with the nearest heading above it and the Markdown block it's in. */
export interface Pointer {
  readonly target: string;
  readonly heading: string;
  readonly text: string;
}

const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];
const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
const CODE = /`([^`\s]+)`/g;
const IMPORT = /(?:^|\s)@([^\s`]+)/g;
const HEADING = /^#{1,6}\s/;
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;
const FENCE = /^\s*(?:```|~~~)/;

/** Whether a path a doc names could be a Markdown file in the repo: not a URL, a glob, or a path outside the repo. */
function couldBeDoc(target: string): boolean {
  return target.endsWith('.md') && !target.includes('://') && !/[*?[\]]/.test(target) && !/^[~/]/.test(target);
}

function targets(text: string): string[] {
  const found = [LINK, CODE, IMPORT].flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[1]!.split('#')[0]!));
  return [...new Set(found.filter(couldBeDoc))];
}

/**
 * The pointers in a doc's text, in order. A pointer's block is the table row, list item or paragraph it's in, and a
 * list item keeps the line leading into its list when that line ends with a colon. Fenced code holds examples, not
 * pointers, so it's skipped.
 */
export function pointers(text: string): Pointer[] {
  const found: Pointer[] = [];
  let heading = '';
  let fenced = false;
  let block: string[] = [];
  let item = false;
  let leadIn = '';
  const flush = () => {
    if (!block.length) return;
    const body = block.join('\n');
    const kept = item && leadIn ? `${leadIn}\n${body}` : body;
    for (const target of targets(body)) found.push({ target, heading, text: kept });
    // A paragraph ending in a colon leads into the list after it, until something that isn't a list item comes.
    if (!item) leadIn = body.endsWith(':') ? block[block.length - 1]! : '';
    block = [];
  };
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) {
      flush();
      fenced = !fenced;
      leadIn = '';
      continue;
    }
    if (fenced) continue;
    if (!line.trim()) {
      flush();
      continue;
    }
    if (HEADING.test(line) || line.startsWith('|') || ITEM.test(line)) {
      flush();
      item = ITEM.test(line);
      if (!item) leadIn = '';
      block = [line];
      if (HEADING.test(line)) {
        flush();
        heading = line;
      } else if (line.startsWith('|')) flush();
      continue;
    }
    // A line that goes on from a list item is part of the item; any other line starts or goes on with a paragraph.
    if (!block.length) {
      item = false;
      leadIn = '';
    }
    block.push(line);
  }
  flush();
  return found;
}

/** The files git would commit: tracked ones, and untracked ones it doesn't ignore, by their path in the repo. */
function files(root: string): Set<string> {
  return new Set(
    git('-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean),
  );
}

/** Every instruction file, the root's first, then each folder's in path order, with AGENTS.md before CLAUDE.md. */
function instructionFiles(known: ReadonlySet<string>): string[] {
  const folder = (p: string) => path.posix.dirname(p).replace(/^\.$/, '');
  return [...known]
    .filter((p) => INSTRUCTION_FILES.includes(path.posix.basename(p)))
    .sort((a, b) => folder(a).localeCompare(folder(b)) || a.localeCompare(b));
}

/** The repo's docs, in the order the walk reached them: instruction files first, then what their pointers lead to. */
export function walk(root: string): Doc[] {
  const known = files(root);
  const docs = new Map<string, { path: string; reasons: Reason[] }>();
  // A symlink, such as a CLAUDE.md linked to AGENTS.md, is the same doc as the file it points at.
  const byRealPath = new Map<string, string>();
  const queue: string[] = [];
  const reach = (doc: string, reason: Reason) => {
    const real = fs.realpathSync(path.join(root, doc));
    const seen = byRealPath.get(real);
    if (seen === undefined) {
      byRealPath.set(real, doc);
      docs.set(doc, { path: doc, reasons: [reason] });
      queue.push(doc);
      return;
    }
    const reasons = docs.get(seen)!.reasons;
    if (!reasons.some((r) => JSON.stringify(r) === JSON.stringify(reason))) reasons.push(reason);
  };
  for (const file of instructionFiles(known)) {
    reach(file, { kind: 'instructions', folder: path.posix.dirname(file).replace(/^\.$/, '') });
  }
  while (queue.length) {
    const from = queue.shift()!;
    for (const pointer of pointers(fs.readFileSync(path.join(root, from), 'utf8'))) {
      // A path is read from the doc's own folder first, then from the repo root.
      const target = [path.posix.join(path.posix.dirname(from), pointer.target), path.posix.normalize(pointer.target)]
        .map((p) => path.posix.normalize(p))
        .find((p) => known.has(p));
      // An instruction file applies to the paths under its folder whatever points at it, and docs often name one in
      // passing, such as a doc saying what syncs into AGENTS.md.
      if (target === undefined || target === from || INSTRUCTION_FILES.includes(path.posix.basename(target))) continue;
      reach(target, { kind: 'pointer', from, heading: pointer.heading, text: pointer.text });
    }
  }
  return [...docs.values()];
}

/** The walk as the docs step prints it: each doc's path, then each reason, indented under it. */
export function rendered(docs: readonly Doc[]): string {
  return docs
    .map((doc) => {
      const reasons = doc.reasons.map((reason) => {
        if (reason.kind === 'instructions') {
          return reason.folder ? `  for the paths under ${reason.folder}/` : '  for every path';
        }
        const under = reason.heading ? `, under "${reason.heading}"` : '';
        return `  from ${reason.from}${under}:\n${reason.text.replace(/^/gm, '    ')}`;
      });
      return [doc.path, ...reasons].map((line) => `${line}\n`).join('');
    })
    .join('');
}
