---
when: Running a context review, or a step of one that starts agents, such as the doc picker, the finders or the merge
---
# Running reviews

- **Ask before each run that starts agents.** Say how many agents it starts and roughly how many tokens it uses, then wait for a yes. A full review of context-packs#126 started 5 agents: the doc picker, 2 unit finders, the uncovered finder and the merge. It used about 330,000 tokens and took about 5 minutes. At the rate an earlier run measured, that's about 9% of the user's 5-hour usage limit. Each finder used about 70,000 tokens, most of it before it read a doc, so the number of units sets most of the cost. A yes covers that run only, so ask again before the next one. To check one step, such as a prompt's wording, run only that step's agent, or try it on a test fixture.
