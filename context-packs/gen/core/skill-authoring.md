---
when: Writing or editing a skill (`**/SKILL.md`)
---
# Skill authoring

A skill is strategic: it sets the end state and the path to it, and leaves the tactics to the agent. Open with the end state, stated so the agent can check it: what exists, what's true, what the user has seen. Steps are welcome where the path has phases, but each says what to achieve, not how: the mechanism varies too much between the repos and situations a skill runs in to fix in advance.

Pin a tactic only where leaving it open fails:

- an exact command or format the agent would otherwise guess at
- a write to an external system, or anything hard to undo
- a place where agents have gone wrong before

## Frontmatter

Quote a frontmatter value that holds a colon followed by a space, such as a description reading "Build a page: a map of its parts". Unquoted, it isn't valid YAML. Claude Code reads it anyway, but `npx skills` skips the skill, so installing it finds nothing.

## When a script should drive the work

Some skills do the same work on every run, such as checking a change against a set of rules, and produce answers code can check: a path exists, a quote is on a line of its file, every input has an entry. For those, consider a step script: a command the agent runs one step at a time, which prints what to do next and refuses an answer that fails its checks. The skill then says only to run it and do what it prints, and its end state is the script saying it's done. A step script costs code to write, test and ship in the skill's folder, so keep the strategic style when the work varies between repos, or when code can't check its result. The doc on step scripts covers how to build one.
