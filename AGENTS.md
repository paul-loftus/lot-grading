# Working on LotGrade

## Start each session

Read [the current project plan](docs/PROJECT-PLAN.md) before planning or changing code. It records the product goal, implemented scope, next feature, dependencies, and completion criteria. Follow the latest user request when it changes priorities, and update the plan to match.

Check `git status --short --branch` and inspect relevant local changes before editing. The working tree can contain completed features that are not committed yet; preserve that work. Recheck the code and repository state rather than assuming a dated checkpoint is current.

Use [development notes](docs/DEVELOPMENT.md) for architecture and commands, [verification evidence](docs/V0-ACCEPTANCE.md) for actual results, and [the ranked backlog](research/14-professional-feature-priorities/README.md) for feature rationale. Original research assumptions do not supersede the current plan or implemented stack.

## Continue the project

- Keep the interface compact, rigid, and suited to engineering work. Preserve precise numeric input, keyboard access, and clear state feedback.
- Keep engineering calculations in the headless core. Preserve source XYZ, exact planar arcs, explicit units, read-only references, and the separation of display visibility from export inclusion.
- For new saved semantics, update validation/versioning, Undo/Redo, recovery, save/reopen behavior, and documented CAD output together. Unsupported versions must fail clearly instead of losing data.
- Use the change-specific checks in the project plan. Record the date, revision or working-tree state, results, and remaining checks honestly. Independent CAD parsing does not establish actual Civil 3D receiving behavior.
- Use synthetic test data and isolated application profiles. Before committing or pushing, inspect the exact file list and diff for personal files, local paths, source attachments, credentials, and generated artifacts.
- After a meaningful milestone, update the current project plan, relevant user guide, ranked backlog, and acceptance evidence. Leave a concrete next task so another session can resume without reconstructing the conversation.
