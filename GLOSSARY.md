# context-review

The review that checks a change against the context a repo gives its agents, and the context-packs terms it reads that context with.

## Context packs

The review reads a repo's [context packs](https://github.com/mjewell/context-packs) when it has them. These are the terms from there that it uses.

**Pack**:
A collection of pack rules and pack docs that can be synced into a repo's instruction file.


**Rule**:
One instruction to agents, in a pack, a doc, or the instruction file. Not a Claude Code rule, which is a file in `.claude/rules/`, or a Codex rule, which decides whether a shell command may run.


**Pack rules**:
The rules in a pack's `pack.md`. They load wherever the pack does: where its parent's are when it's inlined, in its own index otherwise.
_Avoid_: "a pack's rules" or "its rules" for these, since a pack's docs hold rules too


**Pack doc**:
A file of rules in a pack, which an agent reads only when its `when` matches the work. Plain "doc" is fine where a pack, a `when` or `context-packs docs` makes that meaning clear.
_Avoid_: context doc; doc on its own, where a repo's other docs could be meant


**`when`**:
The line saying what work a doc or pack applies to. A pack whose `when` is `always` is inlined.


**Table**:
A pack's list of what to read for which work, written after its pack rules. Each row gives a `when`, and the path of a doc, or of the index of a pack inside it that isn't inlined.


**Instruction file**:
The `AGENTS.md` or `CLAUDE.md` a repo's agents read first.


**Block**:
The part of the instruction file the sync writes, between its markers.


**Inlined**:
Said of a pack whose pack rules are written where its parent's are, in the block or in its parent's index, rather than behind a row of its own.


**Index**:
A doc the sync writes for a pack that isn't inlined, holding its pack rules and table. The pack's row points at it.


## Review

**Review**:
Checking a change against a repo's packs and instruction file, to produce findings. It's either a CI review or a local review.

**CI review**:
A review the workflow runs on a PR, which posts its findings for context-review.
_Avoid_: context-review, review action, CI check

**Local review**:
A review context-review runs in the author's session, through context-findings, for a change that CI didn't review.

**context-review**:
This tool: its CLI, its CI review and its skills. Its skill of the same name is the one an author runs, as `/context-review`, to go through a PR's findings and decide each one.
_Avoid_: for the CI review alone; call that the CI review

**Unit**:
The docs one finder checks: a run of the review's docs, the instruction files then the docs the doc picker found, up to the repo's `steps.finders.unitChars` characters.

**Finder**:
An agent that checks a diff against one unit, or the uncovered finder.

**Uncovered finder**:
The finder with no unit, which reads the whole diff for uncovered choices and searches every unit's docs for a rule that settles each one.

**Group**:
The merging agent's answer for one finding: the ids of the finders' findings it merges, with its kind, headline and take.

**Wizard**:
The command an agent runs a review through, one step at a time: `context-review`, the CLI, which the context-findings skill runs in a local review and in CI alike. Each step prints what to do next, with every command in full. It's a state machine: its state is which files the run folder holds, and it refuses a step whose checks fail.
_Avoid_: script, orchestrator (the agent that runs it)

**Orchestrator**:
The agent that runs the wizard's `init` and `next`, and starts the subagents they name.

**Run folder**:
The folder `init` makes for one review, in `context-review-runs` under the temporary folder, which holds its state, the answers the wizard took and the findings. Every command the wizard prints names it. No agent writes in it.

**Answers folder**:
The folder beside a run folder, in `context-review-answers`, where agents write their answers for the wizard to read. Each brief names the file its agent writes.

**Brief**:
The prompt the wizard gives one finder, or the merging agent: the skill's prompt for it, with the commands it reads through and where its answer goes.

**Doc picker**:
The agent that chooses which docs a review reads beyond the instruction files. It reads the change first. The wizard serves it a few docs at a time, starting with the instruction files. For each, it answers which docs a coding agent would read because that doc points there, and which of those pointers it follows, until every doc found is read. It also names searched docs.

**Pointer**:
A doc the doc picker names in its answer for a doc it was served, with the text in that doc that points there, copied from one line.

**Skipped pointer**:
A pointer the doc picker didn't follow, with the reason its doc can't govern the change. No finder reads its doc, and `next` prints each one. The uncovered finder still searches it.

**Searched doc**:
A doc the doc picker found by a search of its own rather than through a pointer, with the reason it might apply. It joins the queue like a pointer's doc.

**Served doc**:
A doc the wizard printed through `doc`. A unit's answer is taken only once every doc in the unit was served.

**Finding**:
One choice in a diff that the review reports. It is a deviation, a conflict or an uncovered choice.

**Deviation**:
A finding where the change goes against a written rule.

**Conflict**:
A finding where two rules point opposite ways at the same spot.

**Uncovered choice**:
A finding where the change makes a kind of decision that will come up again, another way would be reasonable, and no rule covers it.

**Routed**:
Said of a rule an agent doing the work would have read: one in an instruction file whose folder holds the paths the work changes, or in a doc that pointers lead to from one, each fitting the work. `context-review` works it out for each deviation as it goes through them.

**Summary**:
The one comment a CI review keeps on a PR, counting the findings and carrying every finding for context-review.

**Review thread**:
A thread on the diff that a CI review opened for one finding.

**Pairing**:
Deciding, in one CI review, which finding is about the same issue as which review thread. Each finding and each thread is in at most one pair, and a thread pairs with a finding from each CI review that finds its issue again.
_Avoid_: matching, continuing

**Commentary**:
What a CI review tells the author about a review thread's replies, when they give the author a reason to act.
