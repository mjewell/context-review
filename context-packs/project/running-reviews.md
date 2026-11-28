---
when: Running a context review, or a step of one that starts agents, such as the doc picker, the finders or the merge
---
# Running reviews

- **Ask before each run that starts agents.** Say how many agents it starts and roughly how many tokens it uses, then wait for a yes. A full review of a PR with 18 docs started 8 agents: the doc picker, 6 finders and the merge. It used about 500,000 tokens, which was 14% of the user's 5-hour usage limit. A yes covers that run only, so ask again before the next one. To check one step, such as a prompt's wording, run only that step's agent, or try it on a test fixture.
