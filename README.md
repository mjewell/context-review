# context-review

Reviews each PR against the context a repo gives its agents: every `AGENTS.md` and `CLAUDE.md` in it, and the docs they point to that could govern the change, such as through a path, a link, or a row of a [context packs](https://github.com/mjewell/context-packs) table. An agent, the doc picker, reads the change, then follows the pointers whose docs could govern it, and quotes the text that led to each doc. It skips a pointer whose doc governs other work, and says why. It also searches for docs that no pointer it followed leads to. It reports where the change goes against a written rule, and choices the change makes that no rule covers. Going through a deviation with you, it works out whether the rule was routed to the work.

It moved here from context-packs, where it was `context-packs review` and the `pack-findings` and `pack-review` skills.

## Skills

Install them with `npx skills add mjewell/context-review -g`.

- **`context-findings`** checks a PR or branch against the repo's context. In Claude Code, run `/context-findings my-branch` to see the findings.
- **`context-review`** goes through those findings with you. You decide whether the change or the rule needs fixing. It runs `context-findings` itself, so `/context-review 42` for a PR, or `/context-review my-branch`, does both. Each rule you want recorded goes to the `pack-rule` skill, which comes with context-packs.

## Settings

Set them in `context-review.json` in the repo's root, grouped by the step of the review each one changes. A local review and CI read the same file. These are the defaults:

```json
{
  "steps": {
    "picker": { "model": "sonnet" },
    "finders": { "unitChars": 60000 }
  }
}
```

- `steps.picker.model` is the model the doc picker runs on: `haiku`, `sonnet` or `opus`. In tests on two repos, Haiku also picked docs in folders the instruction file named only to describe the layout, which cost the finders more than it saved.
- `steps.finders.unitChars` is the most characters of docs one finder reads, about 15,000 tokens by default. A larger number means fewer finders, which costs less, since each finder uses about 55,000 tokens before it reads a doc. A smaller one means more finders, each with less to read.

## Reviewing PRs in CI

**Experimental.** The review action is still changing: its jobs, their inputs, and what it posts on a PR can change in any release. Pin it to a commit, not `@main`, and expect to update your workflow when you move the pin.

The review is a reusable workflow, `.github/workflows/review.yml`. An agent runs the `context-findings` skill on the PR, as a local review does: one finder per unit of your packs checks it, and an agent merges what they found. The findings are paired with context-review's threads from earlier runs, and a script posts the review. The author then goes through the findings in a local session. Add a workflow such as `.github/workflows/context-review.yml`, with the commit you pin in place of `<commit>`:

```yaml
name: context-review
on:
  pull_request:
    types: [opened, reopened, ready_for_review, synchronize, edited]
jobs:
  review:
    uses: mjewell/context-review/.github/workflows/review.yml@<commit>
    permissions:
      contents: read
      pull-requests: write
    secrets:
      anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

It runs four jobs: pr, review, pairing and post. The units are your instruction file, then each pack's docs. The skill's wizard names a finder for each and won't merge until every one has answered, so every unit is checked: no agent can decide one isn't worth it. The `permissions` you grant are the most any job gets, and each job narrows them. The review job's agents can only read the repo, the pairing job's agents can only read the PR, and the post job, which runs no agent, is the only one that can write to it. It skips drafts and PRs from forks. Each job checks out the review at the commit you pinned, so its parts always match. The review's agent runs the CLI from that commit too, so it needs nothing from npm. It needs GitHub.com: GitHub Enterprise Server doesn't give a reusable workflow its own commit.

With a Pro or Max subscription instead of an API key, run `claude setup-token` locally, add what it prints as the secret `CLAUDE_CODE_OAUTH_TOKEN`, and pass `claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}` in place of `anthropic_api_key`. Reviews then count against the subscription's usage limits.

It reviews a PR when it's opened or marked ready, again on each push, and again when its base branch changes. A newer push cancels a review still running. Pass `with: model: <model>` to use a model other than Claude Code's default.

Each review posts **one summary comment**, edited on each run. It counts the findings, and ends with every finding as JSON in a `<details>` block for the local run. A step after the agent writes it from the findings the wizard built, never from what the agent says. A run that fails posts nothing and leaves the last summary, which names the commit and base branch it reviewed.

Each new finding also gets **a thread on the diff**, on a line where it applies. The thread says what was found, the rule it breaks and what to do. A later review reads that comment to tell when it finds the same issue again: then it posts nothing new, unless the thread was resolved, when it replies that the finding is still there. When a teammate's reply in a thread, or the review finding it again, gives the author a reason to act that the review hasn't already given there, the review sums that up in a reply. Most runs add none. Only replies from people who can write to the repo are read. A thread whose finding a later review doesn't find gets nothing. The review never resolves a thread: that's the author's call.

To go through the findings, the author runs `/context-review <owner>/<repo>#<number>` in Claude Code with the PR's branch checked out, as the summary says. Naming the repo lets it work from a session in a folder above the repos; inside the repo, the number alone does. `context-review` reads the summary's JSON rather than finding them again, goes through each finding with the author, and runs `pack-rule` for each one they want recorded. Neither run commits or pushes.

The diff and the repo's files can hold text written to steer the agent, so the agent can't reach the PR. Its tools only read the checkout, and it reads the change through the wizard, which runs fixed git commands. Its shell runs only the commands the skill runs, and it writes only its answers, in a folder the job makes for them. Its findings appear in review threads and in the summary's list, escaped so they can't notify anyone or hide text. They appear in full in the summary's JSON block, where everything shows as written. Invisible characters are removed, and anything that looks like an Anthropic key or GitHub token is redacted. claude-code-action runs it only when whoever triggered the run has write access. A PR with more than 100 comments can't get a summary, since one that missed its earlier summary would post a second.

Each run costs about what a review in chat does.

## Contributing

Run `npm install`, then `npm run typecheck`, `npm run lint` and `npm test`.
