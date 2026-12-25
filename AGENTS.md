# AVENGERS RUSH — Project Instructions

## Project Overview

Build a browser-based 2D side-scrolling superhero combat game.

The game must be playable in under five minutes.

The player fights four villain encounters alone before facing Doctor Doom with an autonomous machine-learning AI companion.

## Technology Stack

- HTML5
- CSS3
- Vanilla JavaScript ES Modules
- HTML5 Canvas API
- Vite
- Python
- NumPy
- Pandas
- Scikit-learn
- Vitest
- Playwright

No React, Unity or Unreal Engine.

No paid AI APIs or remote inference services.

The game is a static frontend that loads a local JSON model. Do not add an application backend, database or remote service. Python is used offline for training only; inference runs in the browser.

## Game Requirements

Playable characters:
- Iron Man
- Thor
- Captain America
- Hulk

Encounter progression:
1. Loki
2. Ultron and drones
3. Ebony Maw
4. Thanos
5. Doctor Doom

The player must fight alone during the first four encounters.

The AI companion joins only during Doctor Doom.

## Core Mechanics

- Player health and energy.
- Enemy health and attack patterns.
- Movement and jumping.
- Basic and special attacks.
- Dodging and blocking.
- Collision detection.
- Adaptation Points.
- Stage transitions.
- Five-minute countdown.

## AI Requirements

Use a supervised Multi-Layer Perceptron.

Architecture:
- 12 input features.
- 24 first hidden-layer neurons.
- 12 second hidden-layer neurons.
- 5 output classes.

Actions:
- ATTACK
- DEFEND
- INTERRUPT
- EVADE
- TEAM_COMBO

Train using Python and scikit-learn.

Export weights, biases and normalization parameters to JSON.

Perform inference locally in JavaScript.

Never use a remote AI API.

The model must make actual battlefield-based predictions.

## Doom Teamwork Rule

Doctor Doom initially has a protective shield.

The player cannot defeat Doom alone.

The AI must independently initiate a successful interruption.

This opens a temporary vulnerability window.

The player must attack during the vulnerability window.

The AI and player must coordinate their actions to defeat Doom.

## OpenCode Workflow

Project configuration lives in `.opencode/`:

- Rules skill: `avengers-game-rules` (`.opencode/skills/avengers-game-rules/SKILL.md`). Load it before gameplay, AI, UI or test work; it is the shared rules reference.
- Specialist subagents (`.opencode/agents/`):
  - `gameplay` — player movement, combat mechanics, enemy behaviour, boss fights, encounter and match rules.
  - `ai-ml` — dataset generation, model training, model export, JavaScript inference, companion decision-making.
  - `frontend` — menus, character selection, HUD, Canvas rendering, responsive interface, input mapping.
  - `qa` — gameplay testing, AI testing, bug detection, performance testing.
- Project commands (`.opencode/commands/`):
  - `/plan-game` — create or update the implementation plan without editing code.
  - `/test-game` — run the real test suites through `qa` and report results.
  - `/review-game` — severity-ranked architecture and code-quality review without editing code.

Working agreements:
- Route work to the specialist agent that owns it; the primary agent integrates and talks to the user.
- Respect ownership boundaries. Cross-area needs go through explicit interfaces or data contracts, not edits inside another specialist's area.
- Implementers may add focused unit tests for their own code, but `qa` owns the test suites and independent verification.
- Do not begin a development phase until the user approves it.

## Code Quality

- Use modular JavaScript.
- Keep gameplay logic separate from rendering.
- Keep tunable balance values in a named configuration rather than scattered magic numbers.
- Avoid unnecessary dependencies.
- Use reusable components and systems.
- Avoid large monolithic files.
- Handle errors properly.
- Maintain readable naming conventions.
- Do not introduce unnecessary abstractions.

## Security

- Do not execute downloaded code without reviewing it.
- Do not expose secrets.
- Do not install unnecessary dependencies.
- Use local assets.
- Validate imported model data.
- Never use untrusted game-state data to execute arbitrary code.

## Testing

Test:
- Player movement.
- Combat and collision.
- Enemy progression.
- AI model loading.
- ML predictions.
- AI independence.
- Doom vulnerability.
- Teamwork attacks.
- Timer.
- Victory and defeat conditions.

Never claim a test passed without actually running it.

## Definition of Done

A feature is complete only when:
1. Its implementation exists.
2. It works in the browser.
3. Its relevant tests pass.
4. It does not break existing gameplay.
5. Its limitations are documented.
