---
when: Writing a skill whose work a step script drives, building or changing a step script, or writing the prompt for an agent one starts
---
# Step scripts

A step script is a command an agent runs one step at a time, which prints what to do next and refuses an answer that fails its checks. It can start subagents for parts of the work, which hand their answers back through it too. The script holds the process, and each agent, the skill's own and each subagent, gets one small problem with an answer the script can check. An agent with a wide brief decides how much of the process to do, and how, so runs vary with those choices. A small, well-defined problem puts the agent's judgment where only an agent can supply it.

- **Tell an agent only what its problem needs.** Leave out what later steps do with its answer, how output is paged, and when the run ends: the script's output says what to do next. Each fact about the wider process is one more thing the agent can act on, and runs vary with what it does with each.
- **State the success criteria so a script can check them.** Give the answer's shape as a schema, with each field's meaning in its description, not in the prompt's prose. Check each answer against the schema and against the files it names, such as a path that must exist, or a quote that must be on a line of its file. Check that every piece of input it was given has an entry. Checks this exact can't refuse a right answer.
- **Push back with what to fix.** A refusal names each thing that's wrong, and the command to hand the answer in again, so the agent fixes its answer instead of starting over.
- **Break the work down as far as it reasonably goes.** The script serves its input a piece at a time, such as a few files per turn, and names one agent for each part of the work. Don't hand one agent the whole task to split up: an agent left to decide whether a part was worth checking skipped parts when the input looked small.

The skill's `SKILL.md` stays short: run the script, do what it prints, and stop when it says the work is done. The script ships in the skill's folder, since an installed skill holds only that folder. The doc on skill authoring says when a skill should use one.
