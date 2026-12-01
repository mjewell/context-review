---
when: Drafting an overview or diagram of how a system or codebase works, such as a page or diagram of its flows, its parts, or how its files connect
---
# System overviews

An overview shows a system's shape, so a reader can talk about how it works and see where a change might pay off. Edge cases and full reasons stay in the spec and the code. Start everything small, so the structure reads at a glance, and let the reader open any part to see how it behaves.

## Behaviour

- Lead with one map of the whole system that fits on a screen: its parts as boxes, and who talks to whom as arrows. Group the boxes in labelled bands by where they run, and give each band a one-line note on what it does there. Label every arrow with what it carries. Clicking a part shows a one-line definition, and links to the flow that shows it step by step. Define each term that has no box in one line under the map. A list of parts says less than their interactions.
- Show each common flow as a sequence diagram, in a tab of its own. Lay it out as below.
- Show each variation as a change to the typical path: highlight the steps it adds, and fade the steps it skips. The reader learns the common path once, and reads each variation as a difference from it.

### Flow diagrams

- Draw a flow as a grid of rows, one step per row. The lanes take the left three fifths. The step's text takes a column on the right, headed "What happens".
- Give each lane a header box, styled by the kind of party it is, with a legend for the kinds. Draw a thin line down the middle of each lane, and a thin line between rows. The eye can then follow one party down and one step across.
- Label every arrow with what it carries: the command, the event or the data. Draw the reply in the same row, as a dashed, muted arrow labelled with what comes back. Draw a refusal or a stop in the stop colour. Draw work done inside one party as a small labelled box on its lane, not as an arrow. A reader who looks only at the diagram can follow the flow.
- In the text column, number each step and say in one line what it means. When a step has more to say, give it a caret that opens it in place. Opened, it shows at most three lines of pseudocode: what the step refuses, what state it writes, and what it hands back. Add a "why" line only where the code doesn't make the reason clear. Offer a way to open every step at once. A reader who looks only at the text column can also follow the flow.
- Put the variations as chips above the grid, with "Typical" first. An added row gets the variation tint and a "variation" tag. A skipped row fades and loses its number. Under the grid, give the flow's takeaway in one line.
- Keep the grid in a box of its own that scrolls sideways, so labels never shrink. On a narrow screen, move the text column under the lanes.
- When a flow doesn't fit lanes, such as one with many parties acting at once, choose a layout that reads better. Keep the labelled arrows and the text column.

## Code

- Group files by which entry points reach them, worked out from the imports rather than drawn by hand, so the groups are facts about the code.
- Draw only the import edges that decide a file's group: without the edge, the file would still be reached, but from one side only. Those are the imports worth questioning. A full import graph is too much to read, and tags such as "imports only types" end up on most edges.
- Let the reader put one file in the middle, with what it imports on one side and what imports it on the other. Each edge names what it takes and why.
- Treat a script's commands and a class's methods as its interface. Give each its own block, which opens to its pseudocode, whether or not it's exported.

## Look

Every section uses the same marks for the same things, so a party looks the same on the map, in a lane header and in the files. Use only these colour roles, with the values below unless the page must match a house style:

```css
:root {
  --bg: #f5f6f8; --panel: #ffffff; --fg: #161a20; --muted: #5b6472; --line: #d7dbe2;
  --agent: #0f6e68; --agent-bg: #e3f2f0;   /* an agent; also links and focus */
  --var: #a3530a; --var-bg: #fbf0df;       /* a variation's added steps */
  --stop: #b42318;                         /* a refusal or a stop */
  --sans: "IBM Plex Sans", system-ui, sans-serif;
  --mono: "IBM Plex Mono", ui-monospace, monospace;
}
@media (prefers-color-scheme: dark) { :root {
  --bg: #101317; --panel: #171b20; --fg: #e5e8ec; --muted: #98a1ad; --line: #2b3138;
  --agent: #5cc9bd; --agent-bg: #123029; --var: #f0b25c; --var-bg: #31250f; --stop: #f97066;
} }
```

- Mark each kind of party the same way everywhere. An agent is a box with an agent outline on an agent tint. A script with no agent is a plain box with a solid outline. A person is a box with round ends. An outside service has a dashed, muted outline.
- Set prose in the sans font. Set commands, arrow labels, file names and pseudocode in the mono font. Set small labels, such as lane subtitles and column heads, in small mono capitals in the muted colour.
- Put the page on the background colour, and each diagram, panel and file box on the panel colour, with a one-pixel line-colour border.

## Leave out

- Tables that cross every behaviour with where it lives, or list every command or state file. They're complete but not skimmable, and the spec already holds that detail.
- Lists of candidate changes. Those come up in a conversation about the overview, not in the overview.
