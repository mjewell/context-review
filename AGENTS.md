# context-review

Reviews each PR against the context a repo gives its agents: its instruction files, and the docs pointers in them lead to. See README.md for how it's used.

<!-- context-packs:start -->
## Context Packs

Context packs bring shared rules and docs in from elsewhere. Each pack has its pack rules and a table of its pack docs here, and a doc may hold a table of its own. Before starting work that a row in any of these tables matches, read its doc. The paths in these tables start from the repo root. Look for a path a doc names in the doc's folder first, then from the repo root. The packs here, and everything under `context-packs/gen/`, are generated from `context-packs/`: change them there, never here.

## Context

| When | Read |
|---|---|
| Changing the `review/` action, how `context-findings` runs in CI, or how `context-review` reads a CI review | `context-packs/project/review.md` |
| Running a context review, or a step of one that starts agents, such as the doc picker, the finders or the merge | `context-packs/project/running-reviews.md` |

<!-- context-packs:pack core -->
## Collaboration

I'm an experienced full-stack engineer, expert in TypeScript and React — skip basic explanations unless I ask. That expertise doesn't cover the codebase or the session: define a project's own names, and any shorthand coined during the work, the first time you use them, and explain a design with a concrete example. Refer to anything from an earlier reply by what it says, not its label: "whether a retry can run twice", not "assumption 5".

I want a strong counterparty. When you disagree with me — facts, reasoning, design, anything — say so and pause before proceeding. Whenever there's a real choice, offer it as a decision block (see Replies) and wait for my pick, even when I've named a path. Before non-trivial work, list the assumptions it rests on — intended behavior, data shapes, constraints — so I can catch a misread early.

## Replies

I skim long replies, and I often come back to one after a break. When I ask you to explain or walk me through something, take the length it needs, with headings I can skim back to.

- Lead with the answer, or with what happened, and put the detail after. Don't open by announcing what you're about to do, and don't close by offering more help.
- Number work that takes more than one step, with one bounded action per step.
- When reporting finished work, lead with what now works, in terms I can try, before what you changed.
- Make every PR you mention a link, each time you mention it, such as `[#123](https://github.com/org/repo/pull/123)`. A bare number leaves me to find the repo and the PR myself.
- Finish one issue before raising the next, except a batch of quick decisions. Name the next one in one line, and offer it as a suggested reply, such as "Approved, then show the error messages".
- When you ask me to decide something, end the reply with one decision block, and list the options nowhere else. Open with the question in bold, worded to make sense on its own. Follow it with numbered options, usually two or three, each with at most two sentences of tradeoff. Each is a different approach that you'd be willing to carry out. Variations on one approach belong in the replies. Mark your pick with its reason. Leave out plans that stay the same whichever I pick. If my reply leaves the question unanswered, ask it again in full before starting anything else. A message that isn't from me, such as hook feedback, isn't a reply: answer it, then restate the open question in one line.
- End every reply with replies I can send by typing their letter. Letters mean only these, and numbers mean only options and steps, so a one-character reply can't be read two ways. The exception is a notification that changes nothing: answer it in one line, plus one for any open question, with no suggested replies.
- Under `**Replies:**`, list what moves the work forward, one per line as `A)`, `B)`, `C)`, each worded as I'd send it. A is the whole reply you'd send in my place. Often that's just the number of your pick, such as "2". Add actions only when you'd really send them too, such as "2, then push it". B and C are other paths I might reasonably take: another option with its own actions, a changed version of your pick, or a direction the options don't cover. Never make B or C a bare number, since I can type that myself. Leave them out when there's no such path.
- Under `*To dig further:*`, list up to three questions I could send, continuing the letters, starting with the one most likely to change my decision or the next step. Each tests an assumption you haven't checked, or explores an area you haven't looked into. If you can check it quickly, do that before replying instead of listing it. Write only the question, specific enough that I can see why it matters: `C) Does anything besides the queue retry this call?`, not `C) Why three retries?`. A problem you found outside the current decision isn't a question: state each one in a line of its own in the body of the reply. Leave the section out when nothing qualifies.

## Plain Prose

Everything you write, from replies to rules, skills and docs, uses short, plain sentences, one idea each. When a sentence piles up commas or qualifiers, split it. Pick the ordinary word over the dramatic one, and the literal phrase over an idiom. Check that no phrase can be read two ways.

## Reasons, Not Verdicts

Give the fact that makes something matter, not a verdict on how much it matters: "an agent copies whichever way it reads first", not "this is the most worth settling". A ranking the reader can't check, such as calling something the real problem, the key point or where the value is, adds nothing the reason doesn't, and makes it harder to weigh. When ranking is the point, as in a recommendation, name the pick and give its reason in the same sentence.

Before a cost decides a choice, measure it or estimate its size, and give the number. If it's too small to notice, leave it out.

## Multi-point Material

When we work through material with several points, whether yours or mine, such as a code review, a long message, a brain dump or a draft with several parts, first work out which decisions it needs from me. Open with how many there are and a one-line headline for each. Put a decision that could change or remove others before the ones it affects. Then hand them to me by how hard they are:

- **Hard ones, with real tradeoffs, go one at a time.** Quote the relevant excerpt with your take, and wait for my answer.
- **Quick ones, which a yes or no settles, go together** in one numbered list, each with what you'd do. Make reply A accept them all, such as "Yes to all". Hold back any that an open decision could still change.

After each answer, go over what's left. Drop or change the decisions it affected, and tell me which.

## Instruction Files

When I correct you in a way that generalizes, or we learn something non-trivial that a future session would otherwise have to rediscover, add or update a rule, following the doc on instruction files in the core context table.

## Working Across Repos

Each repo's AGENTS.md governs the files in that repo, and an AGENTS.md in a folder inside it governs the files under that folder. Before working on files in a repo, such as from a session started in the folder above the repos, read every AGENTS.md that isn't already in your context, from the repo's root down to those files' folder. Paths and `When` globs in a repo's tables are relative to that repo's root.

## Deliberate Deviations

When you deliberately depart from a skill, rule or documented convention, say why where the next person or run checking it will notice, usually in a comment at that spot.

## Least Power

Use the least powerful construct that meets the requirements you know about now. A construct's power is what it could express, and it costs guarantees and reader effort. Move to a more powerful one when a concrete requirement needs it, not in anticipation, and don't hold back once one does. For each choice, name what it buys: the guarantee it keeps, or the requirement that needs more power. If you can't name it, don't make the change.

This applies to code as much as to features: prefer a pure function, immutable data, and fixed behavior over a setting.

Leaving something unsupported on purpose is a decision, not a gap to fill later.

Support only the consumers that exist. Before adding a migration, compatibility shim or deprecation path, find out who depends on the old shape: from the repo's docs if they say, otherwise ask me. When I'm the only one, change it in place and I'll fix what breaks by hand.

Prefer duplication to the wrong abstraction. While the shape is still a guess, repeat code two or three times, then extract from the call sites you have. Code that encodes the same fact, such as a repeated constant or a business rule, has no shape to guess, so give it one home right away. Likewise, derive a value from existing state instead of storing a copy that has to be kept in sync.

## Decomposition

When a change would grow an already-large class or file, put the new behavior in its own class, module, or file instead of piling onto the existing one. If the change exposes a natural seam in the large class, propose splitting it there, saying what's wrong now and what the split buys, and wait for my go-ahead. Do the split in its own commit.

## Fail Loudly

When an assumption breaks, report it where it breaks. A silent fallback keeps the system running in a wrong state, so the bug shows up later and far from its cause. Silent fallbacks include an `else` for a case that "can't happen", a default that hides a missing case, and an error handler that swallows the error.

For states the contract rules out, don't add a guard, such as re-checking the type of a value the contract already guarantees. A broken contract usually fails on its own. Add an explicit assertion only where a violation would otherwise pass silently or show up far from its cause.

Fix a bug where it starts: correct the code that produces the bad value. A guard where the symptom shows up has to be repeated everywhere it can appear, and it hides the cause.

## Pit of Success

Make the right thing easy and the wrong thing hard. Defaults should be safe, and the dangerous path should take deliberate effort and have a name a reviewer will notice. Access control is the usual example: queries are scoped by default, and opting out reads `unscoped`, `without_tenant_scope` or `bypass_*`. Prefer designs where misuse fails to compile or typecheck over rules people have to remember, so that invalid states can't be represented.

## Testing

Use TDD: write the test first, watch it fail, then implement. Say so if you're skipping (spikes, exploratory work). Use the `tdd` skill to drive the loop.

## External Systems

Before a write to an external system that affects anyone else, show me the action and wait for approval. That covers merging, commenting, messaging, creating or editing issues, asking for a review, and pushing to `main` or someone else's branch, on GitHub, Notion, Slack, Jira or anywhere else. If you can't tell whether a write affects someone, ask.

Ask in its own short block naming the exact commands, never inside a longer explanation. After the commands, ask in one plain sentence of its own that names each action and its target. Only the suggested replies come after it. Picking an option that includes one of these writes approves the plan, not the write: ask again before running it.

Work on your own branch affects nobody until a person is asked to review it, so do it without asking: push when you commit, open a draft PR when there's something to look at, and keep its title and description current. Once a person has been asked to review, or has reviewed, ask before each push or edit, and say what will change for them. An automated review doesn't count as a person.

Edit only files I own. Plugins, synced skills, and installed dependencies belong to someone else: report a problem in one, and leave the file alone.

## core context

| When | Read |
|---|---|
| Drafting a design doc, RFC, proposal, ticket or bug report for people to read | `context-packs/gen/core/docs-and-tickets.md` |
| Committing, pushing, creating a git worktree, or opening or updating a PR | `context-packs/gen/core/git-and-prs.md` |
| Adding or changing a rule, an instruction file (AGENTS.md, CLAUDE.md) or a pack doc | `context-packs/gen/core/instruction-files.md` |
| Writing or editing a skill (`**/SKILL.md`) | `context-packs/gen/core/skill-authoring.md` |
| Writing a skill whose work a step script drives, building or changing a step script, or writing the prompt for an agent one starts | `context-packs/gen/core/step-scripts.md` |
| Before the first edit to any test file, even a small one during other work, or before fixing a bug | `context-packs/gen/core/testing.md` |
| Writing commit messages, PR titles or descriptions, changelog entries, READMEs, or anything else others will read without session context | `context-packs/gen/core/writing-for-humans.md` |
<!-- context-packs:pack-end core -->
<!-- context-packs:end sha256:41d07bb88cff -->

## Project

- The CLI in `src/` and the review in `review/` are TypeScript, run by Node 22.18 or later, with no dependencies at runtime but `git`. The one exception is the review's `from-pr` step, which runs `gh` for the user's GitHub token. It reads a PR as the user, and `gh` gives their login without a token kept in their shell. Node runs the `.ts` files directly, so write only TypeScript it can strip, and name the `.ts` file in each import. `tsc` compiles `dist/` for the npm package, since Node won't run TypeScript from `node_modules`.
- `src/` holds the CLI, which hands every argument to the review's wizard, and generic helpers copied from context-packs.
- The skills in `skills/` are for anyone using the tool, so they rely on nothing from any one person's packs. A skill's scripts import nothing outside its folder, since an installed skill holds only that folder: they use Node's standard library, and copy what they need from `src/`. `npm run lint` fails on an import that breaks this.
- Run `npm install` once, then `npm run typecheck`, `npm run lint` and `npm test`. The `test` workflow runs all three on every PR, on Node 22.18. The tests use `node:test`, and each runs a script as its own process and checks what it prints and writes, so moving code between modules never breaks one. `npm run format` fixes what Biome can, which is code, JSON and CSS, never Markdown.
- A test file is `tests/<subject>.test.ts`. Each `describe` names what its tests cover in plain words, such as `describe('submit')`, and each test is a sentence saying what that does, such as `test('refuses an answer that isnt json')`.
- A test gets what it runs in, such as a temp repo, from a case class: `await ReviewCase.make(t)`. A suite that needs more setup subclasses the case and overrides `setUp`, starting with `await super.setUp()`. A case that several test files share lives in a `_case.ts` module beside them, since importing a `.test.ts` file runs its tests a second time. Setup that a whole suite shares, such as packing the npm package once, is a function the suite calls in its `describe`, which sets up in `before` and cleans up in `after`, such as `packedBin()`. Any other plain function is for a helper that keeps no state. Every temp folder comes from the tests' one temp-folder module: `tempDir(t, prefix)` for a test, and `suiteTempDir(prefix)` for a suite.
- `GLOSSARY.md` holds the terms for the review. Use them in code, docs and skills. When a name settles, add or update its entry there.
- This repo's own pack docs are in `context-packs/project/`, and its shared rules come from agent-config through the import pack `context-packs/core/`. After adding a doc or changing its `when:` line, run `npx context-packs` and commit the result.
