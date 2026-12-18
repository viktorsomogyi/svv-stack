# Repository guide for agents

svv-stack is a harness-neutral plugin of skills and agents. Read
[`README.md`](README.md) for the layout and
[`docs/conventions.md`](docs/conventions.md) for the contract every skill
follows.

## Rules for skills and agents

- Use the neutral verbs from `docs/conventions.md`. Never name a harness tool,
  such as `Agent`, `Task`, or `AskUserQuestion`, in a skill or agent file. Put
  the mapping in the harness adapter.
- Never name a model in a skill or agent file. Name a role from
  `docs/models.md`. If no role fits, add one there.
- Agent files carry `name`, `description`, and `role` in their frontmatter.
  Don't add a `model` field.
- Add `step-up: true` to an agent's frontmatter when a skill spawns it one
  step higher. `sync-agents` then writes a copy at the higher effort for the
  harnesses whose agent files fix the effort.
- Add `read-only: true` to an agent's frontmatter when it must not modify
  files. `sync-agents` then denies it the edit tools where the harness allows.
  A role's read-only access comes from the `Access` column in
  `docs/models.md`.
- In a skill, refer to other svv-stack skills by bare name, such as "run the
  `code-review` skill." The harness adapter adds the namespace.
- In an agent file, refer to an svv-stack skill as `svv-stack:<name>`, such as
  "run the `svv-stack:software-design` skill." A subagent doesn't read the
  harness adapter, so it needs the name the harness installed the skill under,
  and the installer rewrites that form.
- Keep each skill's `name` field equal to its folder name.
- Bump `version` in all four manifests together: `package.json`,
  `plugin.json`, `.claude-plugin/plugin.json`, and `.cursor-plugin/plugin.json`.
- The installer rewrites `<svv-stack>` and `svv-stack:<name>` in the copies it
  makes for Codex and opencode. Keep those two forms, and `](../../docs/`
  links, the only ways a skill or agent refers to the repo or to another
  skill's name.

## Checks

Before you commit, run `npm test`, run `claude plugin validate .` if the
`claude` CLI is installed, and test `node bin/install.mjs install --dry-run`
with `HOME` set to an empty folder. `npm test` also greps the skills and agents
for harness tool names and model IDs. When you change a skill, an agent, an
adapter, or the generator, also run the harness scenarios in
[`tests/README.md`](tests/README.md).

## Commits

If an AI agent writes or edits a commit, end the message with an
`Assisted-by` trailer that names the model, not the agent tool:

```text
Assisted-by: Claude Sonnet 5.5
```

Use it in place of the `Co-authored-by` trailer that your tool adds by
default. If more than one model contributed, add one trailer per model.

## Style

Follow the [Google developer documentation style guide](https://developers.google.com/style):
active voice, present tense, sentence-case headings, and code in backticks.
