---
when: Committing, pushing, creating a git worktree, or opening or updating a PR
---
# Git and pull requests

## Worktrees

Create git worktrees in the repo's `.claude/worktrees/`, each named after its branch with `/` replaced by `-` (`claude/add-scrolls` → `claude-add-scrolls`). Use no generated names and no `wt-` or other prefix, so each name says what the worktree is for.

## Commits

Before committing, search the repo's docs for anything the change makes false, such as an old number, name or behavior, and fix it in the same commit. A later session trusts the doc over the code it hasn't read.

## Pull Requests

Keep each PR small enough to review in one sitting. When one grows large, say why, or propose how to split it. Plan a large story up front as a sequence of smaller PRs. Each may be incomplete on its own, but none may break features already in use; an unfinished feature behind a flag is fine.

Put a refactor in its own PR, apart from changes to behavior or tests. Make each edit a like-for-like swap, so a reviewer can confirm by reading that behavior is the same.

Open PRs as drafts (`gh api repos/{owner}/{repo}/pulls -F draft=true …`), since marking one ready can request reviews automatically. When the work is ready to merge, ask once to mark it ready and merge it when its checks pass. Say whether the merge waits for an automated review as well as CI. Approval covers that PR only, not later ones.

Whenever you push to a branch with an open PR, check that the title and description still match the diff, and update them if they've drifted.

To edit a title or description, fetch the current text (`gh api repos/{owner}/{repo}/pulls/<n> --jq '{title, body}'`) and make the smallest edit that restores accuracy — I edit descriptions too, and rewriting from your earlier copy discards my changes. If the description no longer starts with 🤖, I've taken it over: leave it alone and tell me what's stale.

## Revising PRs Under Review

Keep changes made after a review reviewable on their own, so the reviewer sees what moved without re-reading the whole diff. Once a PR has a review — a comment, or a status change like approval — fix things in new commits instead of amending commits that predate it. A commit pushed after a review can be amended until the next review covers it; before any review, amend freely. The exception is while I'm going through a branch with you: put each round of changes in a new commit, so I can see what moved.

Reviews land while you work, so check right before amending on a branch with an open PR. Use `gh api` on `repos/{owner}/{repo}/pulls/<n>/reviews`, `repos/{owner}/{repo}/pulls/<n>/comments` and `repos/{owner}/{repo}/issues/<n>/comments`.

Force-pushing is fine when the reviewed commits' content stays put — rebasing onto the latest main, or reparenting branches above a revised PR in a stack. Their SHAs may change.

In a stack, while we iterate on review feedback for one PR, commit and push only that PR. Rebase the PRs above it in one pass once we're done iterating: rebasing the whole stack after every fix costs conflicts and force-pushes on branches nobody is reviewing yet.

## Previews

When a branch deploys a preview, link the branch's own URL, not the URL of one deployment. Hosts such as Cloudflare Workers, Vercel and Netlify give each branch a URL that always serves its latest deploy. A deployment's URL changes with every push, so a link to it goes stale after the next one. A repo's own instructions say what its branch URL looks like.
