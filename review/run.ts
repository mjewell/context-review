/**
 * A review's run folder, which holds what the wizard learned. Which files it holds is the run's state: every step reads
 * it, and none stores it apart.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { exists } from '../src/paths.ts';
import { dumps } from '../src/pyjson.ts';
import { quote } from '../src/pystr.ts';
import { Change, Refused } from './change.ts';
import type { FoundAnswer } from './docs.ts';
import type { Finding, RunFinding, RunFindings } from './finding.ts';
import { count, paged } from './pages.ts';
import type { Source } from './report.ts';

const STATE = 'state.json';

export interface State {
  readonly base: string;
  readonly head: string;
  readonly root: string;
  readonly command: string;
  /** The instruction files, which every review reads, before the doc picker adds to them. */
  readonly instructions: string[];
  /** The model the doc picker runs on, and the most characters of docs one finder reads, from the repo's settings. */
  readonly pickerModel: string;
  readonly unitChars: number;
  readonly answers: string;
}

/** A finder: a unit's, by the unit's number from 0, or the uncovered finder, which searches every unit's docs. */
export type Finder = number | 'uncovered';

/** A count and its noun, such as "1 doc" or "3 findings": every step's output and the finders' labels use it. */
export function counted(count: number, noun: string): string {
  return `${count} ${noun}${count !== 1 ? 's' : ''}`;
}

/**
 * Write text to file whole or not at all, by renaming a file written beside it. The run's state is which files exist,
 * such as a finder's accepted answer or the file that starts a phase, so a write cut short must never leave one.
 * Every such file goes through here.
 */
function publish(file: string, text: string): void {
  // Each process names its own, so two steps writing one file at once, such as a doc read twice, don't share it.
  const partial = `${file}.${process.pid}.partial`;
  fs.writeFileSync(partial, text, 'utf8');
  fs.renameSync(partial, file);
}

/** A review in progress, kept in its run folder. */
export class Run {
  readonly folder: string;
  readonly state: State;

  constructor(folder: string) {
    this.folder = folder;
    if (!exists(path.join(folder, STATE))) {
      throw new Refused(
        `There's no review run in ${folder}: its folder is gone, or init never made it. Start a new ` +
          'review with init.',
      );
    }
    this.state = JSON.parse(fs.readFileSync(path.join(folder, STATE), 'utf8'));
    // git reads the repo the review started in, wherever the agent runs the step from.
    process.chdir(this.state.root);
  }

  change(): Change {
    return new Change(this.state.base, this.state.head);
  }

  /** A command as an agent runs it: the launcher this run was started with, its folder, and the step. */
  command(...args: string[]): string {
    return [this.state.command, '--run', quote(this.folder), ...args].join(' ');
  }

  /** Where an agent writes one of this run's answers, such as unit-1.json, in the run's answers folder. */
  answer(name: string): string {
    return path.join(this.state.answers, name);
  }

  /** The file holding the units, which submit writes once it takes the picks, so it marks that the finders can start. */
  get #unitsFile(): string {
    return path.join(this.folder, 'units.json');
  }

  /** The docs each finder checks, once the doc picker's picks are in. */
  get units(): string[][] {
    if (!exists(this.#unitsFile)) {
      throw new Refused(
        `The docs aren't picked yet, so no finder has a brief: run \`${this.command('next')}\` to see what the ` +
          'review is waiting on.',
      );
    }
    return JSON.parse(fs.readFileSync(this.#unitsFile, 'utf8'));
  }

  /** The one-line prompt the orchestrator gives the doc picker. */
  get picker(): string {
    return `Run \`${this.command('brief', 'picker')}\` and follow what it says.`;
  }

  /** A file of the doc picker's loop, in the run folder. */
  #picker(name: string): string {
    return path.join(this.folder, 'picker', name);
  }

  /** How many docs found took an answer for, which is also the number of the doc read serves next, from 0. */
  #answered(): number {
    let n = 0;
    while (exists(this.#picker(`found-${n}.json`))) n++;
    return n;
  }

  /**
   * The docs found so far, in the order they were found: the instruction files, then each new doc an answer names,
   * through a pointer it followed or a search. A doc named again keeps its first place. It's worked out from the
   * answers found took, so no file holds a list that could fall out of step with them.
   */
  found(): string[] {
    const docs = [...this.state.instructions];
    for (const answer of this.#answers()) {
      for (const doc of [...answer.docs, ...answer.searched]) if (!docs.includes(doc.path)) docs.push(doc.path);
    }
    return docs;
  }

  /**
   * Each pointer the doc picker didn't follow, once per doc, with the doc it was in, unless the picker found that doc
   * another way, so no finder checks it.
   */
  skipped(): { path: string; from: string; reason: string }[] {
    const found = this.found();
    const skipped: { path: string; from: string; reason: string }[] = [];
    for (const [n, answer] of this.#answers().entries()) {
      for (const pointer of answer.skipped) {
        if (found.includes(pointer.path) || skipped.some((one) => one.path === pointer.path)) continue;
        skipped.push({ path: pointer.path, from: found[n]!, reason: pointer.reason });
      }
    }
    return skipped;
  }

  /** The answers found took, one for each doc read, in the order the docs were found. */
  #answers(): FoundAnswer[] {
    const answers: FoundAnswer[] = [];
    for (let n = 0; exists(this.#picker(`found-${n}.json`)); n++) {
      answers.push(JSON.parse(fs.readFileSync(this.#picker(`found-${n}.json`), 'utf8')));
    }
    return answers;
  }

  /** Refuses once every doc found is read, since the units are built from them then. */
  picking(): void {
    if (this.phase() !== 'picking') {
      throw new Refused('Every doc found has been read, so there is nothing more to read. Tell whoever started you.');
    }
  }

  /**
   * The docs read serves, by their numbers from 0: the first docs without an answer, as many as fit in chars, or the
   * first alone when it's bigger. Each is marked served, so found knows which docs an answer is about, and serving
   * again before their answers are in serves the same docs.
   */
  serveNext(chars: number): number[] {
    this.picking();
    const waiting = this.awaiting();
    if (waiting.length) return waiting;
    const docs = this.found();
    const batch: number[] = [];
    let size = 0;
    for (let n = this.#answered(); n < docs.length; n++) {
      const length = fs.readFileSync(path.join(this.state.root, docs[n]!), 'utf8').length;
      if (batch.length && size + length > chars) break;
      batch.push(n);
      size += length;
    }
    fs.mkdirSync(this.#picker(''), { recursive: true });
    for (const n of batch) publish(this.#picker(`served-${n}`), '');
    return batch;
  }

  /** The docs read served last whose answers aren't in yet, by their numbers from 0. */
  awaiting(): number[] {
    const waiting: number[] = [];
    for (let n = this.#answered(); exists(this.#picker(`served-${n}`)); n++) waiting.push(n);
    return waiting;
  }

  /**
   * Keep the doc picker's answer for each doc it was served, each the JSON text of a FoundAnswer, in the order they were
   * served. Once that leaves no doc found unread, keep the units built from them too, which start the
   * finders.
   */
  acceptFound(answers: readonly [number, string][], units: (docs: readonly string[]) => string[][]): void {
    this.picking();
    for (const [n, text] of answers) publish(this.#picker(`found-${n}.json`), text);
    const docs = this.found();
    if (this.#answered() === docs.length) publish(this.#unitsFile, dumps(units(docs)));
  }

  /**
   * The finder a command names, as next prints it: `finder <n>` for a unit's finder, or `uncovered`. A bare number is
   * refused, so a log line always says which agent a step is for.
   */
  finder(role: string, n: string | undefined): Finder {
    if (role === 'uncovered' && n === undefined) return 'uncovered';
    if (role !== 'finder' || n === undefined) {
      throw new Refused(`${role} isnt a finder: name one as next does, such as \`finder 0\` or \`uncovered\`.`);
    }
    return this.unit(n);
  }

  /** The unit a unit's finder is named by, from its number as a command gives it. */
  unit(n: string): number {
    if (!/^\d+$/.test(n) || Number(n) >= this.units.length) {
      throw new Refused(
        `There is no finder ${n}: next named finders 0 to ${this.units.length - 1}, and the uncovered finder.`,
      );
    }
    return Number(n);
  }

  /** How a command names a finder, the way finder() reads it back. */
  finderArgs(finder: Finder): string[] {
    return finder === 'uncovered' ? ['uncovered'] : ['finder', String(finder)];
  }

  /** The file a finder writes its answer to, in the answers folder. */
  finderAnswer(finder: Finder): string {
    return this.answer(finder === 'uncovered' ? 'uncovered.json' : `finder-${finder}.json`);
  }

  /**
   * Mark a page of a doc as printed for one reader: the doc picker, or a unit's finder. Each mark is an empty file in
   * the reader's own folder, named for the doc's number in its list and the page, so readers running at once never write
   * the same file, and submit and found can check that every page was read.
   */
  #markPrinted(reader: string, n: number, page: number): void {
    const folder = path.join(this.folder, 'printed', reader);
    fs.mkdirSync(folder, { recursive: true });
    publish(path.join(folder, `${n}.${page}`), '');
  }

  /** The pages of a doc, by its number in the reader's list, that weren't printed for that reader yet. */
  #unprinted(reader: string, n: number, docPath: string): number[] {
    const pages = count(fs.readFileSync(path.join(this.state.root, docPath), 'utf8'));
    return Array.from({ length: pages }, (_, i) => i + 1).filter(
      (page) => !exists(path.join(this.folder, 'printed', reader, `${n}.${page}`)),
    );
  }

  /** One page of a unit's doc, by its path, once that page is marked printed, so no step prints a doc without it. */
  serve(unit: number, docPath: string, page: number): string {
    const n = this.units[unit]!.indexOf(docPath);
    if (n < 0) throw new Refused(`${docPath} isnt one of finder ${unit}'s docs: run each doc command its brief lists.`);
    const text = paged(docPath, fs.readFileSync(path.join(this.state.root, docPath), 'utf8'), page);
    this.#markPrinted(`unit-${unit}`, n, page);
    return text;
  }

  /** The pages of the unit's docs that doc hasn't printed yet. */
  unread(unit: number): { path: string; page: number }[] {
    return this.units[unit]!.flatMap((docPath, n) =>
      this.#unprinted(`unit-${unit}`, n, docPath).map((page) => ({ path: docPath, page })),
    );
  }

  /** Mark a page of a doc read served as printed, by the doc's number from 0. */
  printed(n: number, page: number): void {
    this.#markPrinted('picker', n, page);
  }

  /** The pages of a doc read served that it hasn't printed yet, by the doc's number from 0. */
  unprinted(n: number): number[] {
    return this.#unprinted('picker', n, this.found()[n]!);
  }

  /**
   * The file that holds the review's findings, which finish() writes, so it marks that the run is done. Steps name it
   * in what they print, and read the findings through findings().
   */
  get findingsFile(): string {
    return path.join(this.folder, 'findings.json');
  }

  /** Refuses once the findings are built, since a done run never changes. */
  buildingFindings(): void {
    if (this.phase() === 'done') {
      throw new Refused(
        "Not taken: the findings are already built, so the groups can't change. Tell whoever started you, and stop.",
      );
    }
  }

  /**
   * Finish the run with its findings, and the merging agent's groups, their JSON text, when a merge built them. Each
   * path to the findings writes them here, in one shape: a merge, a review that found nothing, and from-pr.
   */
  finish(findings: readonly RunFinding[], groups?: string): void {
    this.buildingFindings();
    if (groups !== undefined) publish(path.join(this.folder, 'groups.json'), groups);
    const file: RunFindings = { base: this.state.base, head: this.state.head, findings };
    publish(this.findingsFile, dumps(file));
  }

  /** The review's findings, once the run is done. */
  findings(): readonly RunFinding[] {
    if (this.phase() !== 'done') {
      throw new Refused(`The review has no findings yet: run \`${this.command('next')}\` to see what it's waiting on.`);
    }
    return (JSON.parse(fs.readFileSync(this.findingsFile, 'utf8')) as RunFindings).findings;
  }

  /** The finders' findings, numbered for the merge. startMerge() writes it, so it marks that the merge has started. */
  get #sourcesFile(): string {
    return path.join(this.folder, 'sources.json');
  }

  /**
   * Which step the run is at: 'picking' until the doc picker has read every doc it found, 'finders' until next starts the
   * merge, 'merge' until submit-groups builds the findings, then 'done'. With no findings to merge, next builds them, and the run goes from 'finders' to 'done'. Each phase
   * starts when the file that marks it is written, so this is the one place that knows which file that is.
   */
  phase(): 'picking' | 'finders' | 'merge' | 'done' {
    if (exists(this.findingsFile)) return 'done';
    if (exists(this.#sourcesFile)) return 'merge';
    return exists(this.#unitsFile) ? 'finders' : 'picking';
  }

  /** Where submit keeps a finder's answer once it took it, so a later edit to the answer changes nothing. */
  #accepted(finder: Finder): string {
    return path.join(this.folder, 'accepted', finder === 'uncovered' ? 'uncovered.json' : `unit-${finder}.json`);
  }

  /** Refuses once every finder is in, since the merge reads their answers from then on. */
  takingAnswers(): void {
    const phase = this.phase();
    if (phase === 'picking') {
      throw new Refused(
        `Not taken: the docs aren't picked yet, so no finder has a brief. Run \`${this.command('next')}\` to see ` +
          'what the review is waiting on.',
      );
    }
    if (phase !== 'finders') throw new Refused("Not taken: every finder is in, so the finders' answers can't change.");
  }

  /** Keep a finder's answer, its checked JSON text, while the finders' answers can still change. */
  accept(finder: Finder, text: string): void {
    this.takingAnswers();
    fs.mkdirSync(path.dirname(this.#accepted(finder)), { recursive: true });
    publish(this.#accepted(finder), text);
  }

  /** Whether any finder's answer is in yet. */
  anyAnswered(): boolean {
    return this.finders().some(([n]) => exists(this.#accepted(n)));
  }

  /** The finders whose answers aren't in, as finders() lists them. */
  waiting(): [Finder, string, string][] {
    return this.finders().filter(([n]) => !exists(this.#accepted(n)));
  }

  /**
   * Start the merge, once every finder is in: number every finder's findings as <finder>:<index>, such as 0:1 or
   * uncovered:0, so the merging agent
   * can answer with ids and a script can build each finding from the ones it names.
   */
  startMerge(): Source[] {
    const found = this.finders().flatMap(([finder]) => {
      const findings: Finding[] = JSON.parse(fs.readFileSync(this.#accepted(finder), 'utf8')).findings;
      return findings.map((finding, n) => ({ id: `${finder}:${n}`, finding }));
    });
    publish(this.#sourcesFile, dumps(found));
    return found;
  }

  /** Refuses until the merge has started. */
  merging(): void {
    const phase = this.phase();
    if (phase === 'picking' || phase === 'finders') {
      throw new Refused(`The merge can't start yet: run \`${this.command('next')}\` to see whose answers aren't in.`);
    }
  }

  /** The finders' findings, as startMerge() numbered them, once the merge has started. */
  sources(): Source[] {
    this.merging();
    return JSON.parse(fs.readFileSync(this.#sourcesFile, 'utf8'));
  }

  /** Each finder's number, its label, and the one-line prompt the orchestrator gives it. */
  finders(): [Finder, string, string][] {
    const labels = this.units.map((unit) => (unit.length === 1 ? unit[0]! : counted(unit.length, 'doc')));
    const named: [Finder, string][] = labels.map((label, n) => [n, `finder ${n}, ${label}`]);
    named.push(['uncovered', 'the uncovered finder']);
    return named.map(([n, label]) => [
      n,
      label,
      `Run \`${this.command('brief', ...this.finderArgs(n))}\` and follow what it says.`,
    ]);
  }
}

/** A new run folder holding state, and the answers folder beside it. */
export function newRun(state: Omit<State, 'answers'>): Run {
  // Agents write their answers in a folder of their own, so a run folder, which holds what the wizard checked, is
  // never one they can write in. A CI review allows writes in context-review-answers alone, before the agent starts.
  const temp = os.tmpdir();
  fs.mkdirSync(path.join(temp, 'context-review-runs'), { recursive: true });
  const folder = fs.mkdtempSync(path.join(temp, 'context-review-runs', 'context-review-'));
  const answers = path.join(temp, 'context-review-answers', path.basename(folder));
  fs.mkdirSync(answers, { recursive: true });
  publish(path.join(folder, STATE), dumps({ ...state, answers }));
  return new Run(folder);
}
