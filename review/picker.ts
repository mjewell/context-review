/**
 * The doc picker's steps: its brief, read, which serves it the next docs, and found, which checks its answer for them
 * and builds the units once no doc found is unread.
 */
import fs from 'node:fs';
import path from 'node:path';

import type { Values } from '../src/argparse.ts';
import { Refused } from './change.ts';
import {
  type FoundAnswer,
  markdownFiles,
  type Pointer,
  pointerErrors,
  type Searched,
  type Skipped,
  searchedErrors,
  skippedErrors,
} from './docs.ts';
import { paged } from './pages.ts';
import { prompt } from './prompts.ts';
import { counted, Run } from './run.ts';
import { foundSchema } from './schema.ts';
import { answer, page, print } from './steps.ts';
import { packed } from './units.ts';

export function pickerBrief(run: Run): void {
  print(
    prompt('picker-prompt.md', {
      root: run.state.root,
      read: run.command('read'),
      found: run.command('found'),
      files: run.command('files'),
      diff: run.command('diff', '<path>'),
      log: run.command('log'),
      answer: run.answer('found.json'),
      schema: JSON.stringify(foundSchema(), null, 1),
    }),
    '',
  );
}

// About 5,000 tokens a round trip: a few small docs at once, so the picker waits on fewer, and a long doc alone.
const BATCH_CHARS = 20_000;

/** Serve the doc picker the next docs it hasn't answered for: the instruction files, then each doc found, in order. */
export function read(args: Values): void {
  const run = new Run(String(args.run));
  const batch = run.serveNext(BATCH_CHARS);
  const docs = run.found();
  const p = page(String(args.page));
  // Only a doc served alone can take more than a page, since docs served together fit in one.
  const served = batch.map((n) => {
    const doc = docs[n]!;
    const text = paged(doc, fs.readFileSync(path.join(run.state.root, doc), 'utf8'), p);
    run.printed(n, p);
    return `Doc ${n + 1} of ${docs.length} found so far: ${doc}\n\n${text}`;
  });
  if (batch.some((n) => run.unprinted(n).length)) {
    print(served.join('\n\n'), '');
    return;
  }
  const them = batch.length === 1 ? 'it' : 'each of them';
  print(
    `${served.join('\n\n')}\n` +
      `When you have read ${them}, write your answer for ${them} as JSON to \`${run.answer('found.json')}\`, with ` +
      `your tool for writing files, then run \`${run.command('found')}\`.`,
  );
}

/** What's wrong with an answer's entries: one for each served doc, and none for a doc that wasn't served. */
function coverageErrors(entries: readonly { doc: string }[], served: readonly string[]): string[] {
  const named = entries.map((entry) => entry.doc);
  return [
    ...served
      .filter((doc) => !named.includes(doc))
      .map((doc) => `${doc} was served, but your answer has no entry for it`),
    ...named
      .filter((doc) => !served.includes(doc))
      .map((doc) => `${doc} was not served, so your answer cant have an entry for it`),
  ];
}

/** Take the doc picker's answers for the docs read served, and build the units once no doc found is unread. */
export function found(args: Values): void {
  const run = new Run(String(args.run));
  const command = run.command('found');
  run.picking();
  const waiting = run.awaiting();
  if (!waiting.length) {
    throw new Refused(`Not taken: no doc is served yet. Run \`${run.command('read')}\` to get one.`);
  }
  for (const n of waiting) {
    const [first] = run.unprinted(n);
    if (first) {
      throw new Refused(
        `Not taken: you didn't read every page of ${run.found()[n]}: run ` +
          `\`${run.command('read', ...(first === 1 ? [] : [String(first)]))}\`, and read on from there.`,
      );
    }
  }
  const text = answer('answer', run.answer('found.json'), command, foundSchema(), 'hand it in');
  const parsed: { answers: { doc: string; docs: Pointer[]; skipped: Skipped[] }[]; searched: Searched[] } =
    JSON.parse(text);
  const entries = parsed.answers;
  const { root, instructions, unitChars } = run.state;
  const before = run.found();
  const served = waiting.map((n) => before[n]!);
  const files = markdownFiles(root);
  const wrong = [
    ...coverageErrors(entries, served),
    ...entries
      .filter((entry) => served.includes(entry.doc))
      .flatMap((entry) => [
        ...pointerErrors(entry.docs, entry.doc, root, files, instructions),
        ...skippedErrors(entry.skipped, entry.doc, root, files, instructions),
      ]),
    ...searchedErrors(parsed.searched, files, instructions),
  ];
  if (wrong.length) {
    throw new Refused(
      `Not taken: some of your answer isn't right:\n${wrong.map((line) => `  ${line}\n`).join('')}` +
        `Fix it, then hand it in again with \`${command}\`.`,
    );
  }
  const answers = waiting.map((n, i): [number, string] => {
    const entry = entries.find((one) => one.doc === before[n])!;
    const found: FoundAnswer = { docs: entry.docs, skipped: entry.skipped, searched: i ? [] : parsed.searched };
    return [n, JSON.stringify(found)];
  });
  run.acceptFound(answers, (docs) => packed(docs, root, unitChars));
  const docs = run.found();
  if (run.phase() !== 'picking') {
    print(
      `Every doc found has been read: ${counted(docs.length, 'doc')}. Tell whoever started you that the docs are ` +
        'picked, and stop.',
    );
    return;
  }
  print(`${counted(docs.length - before.length, 'new doc')}. Run \`${run.command('read')}\` for the next docs.`);
}
