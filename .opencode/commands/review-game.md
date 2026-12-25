---
description: Review AVENGERS RUSH architecture, code quality and risks without editing files
agent: plan
---

Act as a senior reviewer for AVENGERS RUSH.

1. Read `AGENTS.md` and load the `avengers-game-rules` skill.
2. Inspect the actual repository. Ignore `node_modules/`, `.venv/`, `dist/` and build output.
3. If no game code exists yet, review the configuration and scaffolding only, and state clearly that gameplay code is not present.

Review:
- Modular architecture and separation of gameplay logic from rendering and from the ML pipeline.
- Duplicate logic, dead code, unnecessary dependencies and any unrequested backend services.
- Game-loop performance and per-frame allocations.
- Collision and hit-detection accuracy.
- AI model correctness: architecture, normalization, export, JSON validation and Python/JavaScript inference parity.
- AI decision integration: companion independence, legality handling and no rule-based fallback.
- Doctor Doom shield, interrupt, vulnerability window and teamwork rules.
- Five-minute pacing and timer handling.
- Security: no remote inference, no secrets, no untrusted code execution, local assets.
- Accessibility, responsive interface, error handling and documented limitations.
- Consistency with `AGENTS.md`, the `avengers-game-rules` skill, and the OpenCode agents and commands.

Optional focus for this pass: $ARGUMENTS

Rules:
- Do not modify any project files.
- Ground every finding in files or lines you actually inspected.
- Do not invent findings for code that does not exist; list it as not yet reviewable.

Rank findings by severity (critical, high, medium, low). For each finding, explain the problem, point to the file or area, and recommend the smallest reasonable fix. Finish with the top three actions.
