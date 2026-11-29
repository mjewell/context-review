/**
 * Long output in pages, so a step's output reaches the agent whole. Claude Code shows about 30,000 characters of a
 * command's output, and moves the rest to a file the agent may not be allowed to read, as in CI.
 */
import { Refused } from './change.ts';

// Under what Claude Code shows whole, with room for what a step prints around a page.
const CHARS = 20_000;

/**
 * The text in pages of at most CHARS characters, each ending at a line break. A line longer than a page fills the
 * rest of the page it starts on, then runs across as many more as it needs.
 */
function split(text: string): string[] {
  const pages: string[] = [];
  let page = '';
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    if (page.length + line.length <= CHARS) {
      page += line;
    } else if (line.length <= CHARS) {
      pages.push(page);
      page = line;
    } else {
      let rest = line;
      while (page.length + rest.length > CHARS) {
        const room = CHARS - page.length;
        pages.push(page + rest.slice(0, room));
        page = '';
        rest = rest.slice(room);
      }
      page = rest;
    }
  }
  pages.push(page);
  return pages;
}

/** How many pages the text takes. */
export function count(text: string): number {
  return split(text).length;
}

/** One page of the text, with a line after it that says where it is when there's more than one. */
export function paged(name: string, text: string, page: number): string {
  const pages = split(text);
  if (page > pages.length) throw new Refused(`${name} has ${pages.length} pages.`);
  const body = pages[page - 1]!;
  if (pages.length === 1) return body;
  const more = page < pages.length ? `: run it again with page ${page + 1} for more` : '';
  return `${body.endsWith('\n') ? body : `${body}\n`}(page ${page} of ${pages.length}${more})\n`;
}
