---
description: Create or update the AVENGERS RUSH implementation plan without changing code
agent: plan
---

Act as the lead game architect for AVENGERS RUSH.

1. Read `AGENTS.md`, then load the `avengers-game-rules` skill.
2. Inspect the real project state. Ignore `node_modules/`, `.venv/`, `dist/` and build output, and do not assume files exist.
3. If game code exists, analyze what is implemented and verified. If the project is still scaffolding, produce a greenfield plan.

Cover:
- Requirements already met, with evidence from files and tests actually present.
- Missing systems and requirement gaps.
- Dependencies and hand-off interfaces between gameplay, AI/ML, frontend and QA.
- Architecture and scope risks.
- Open decisions that need the user's approval.
- The smallest next milestone.

Optional focus for this pass: $ARGUMENTS

Rules:
- Do not create, edit or delete project files.
- Do not implement game code or tests.
- Do not invent test results or claim files exist when they do not.

Return a prioritized, phased implementation plan. For each phase include its goal, key deliverables, acceptance criteria and the tests required before the phase is complete.
