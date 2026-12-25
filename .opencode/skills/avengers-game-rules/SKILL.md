---
name: avengers-game-rules
description: AVENGERS RUSH rules for encounters, combat, the ML companion, Doctor Doom teamwork, and victory or defeat. Load before gameplay, AI/ML, UI or test work that depends on these rules.
---

# AVENGERS RUSH Game Rules

This skill is the shared rules reference for all agents. `AGENTS.md` holds the project requirements; this file states the gameplay rules that implementation and tests rely on.

Values marked **TBD** are not decided yet. Keep them in one named configuration and ask the user before treating a guess as final.

## Match structure

- One run contains five encounters in fixed order:
  1. Loki
  2. Ultron and drones
  3. Ebony Maw
  4. Thanos
  5. Doctor Doom
- The player selects exactly one Avenger before the run starts: Iron Man, Thor, Captain America or Hulk.
- Encounters 1-4 are solo. The AI companion does not exist on the battlefield and cannot act, take damage or deal damage.
- The AI companion joins only in encounter 5, the Doctor Doom fight.
- The whole run has a single five-minute (300-second) countdown.
- Pause behaviour and whether the countdown stops outside active gameplay: TBD.

## Player combat

- Resources: health and energy.
- Movement: move left or right, jump.
- Attacks: basic attack and special attack (costs energy).
- Defence: dodge and block.
- A hit lands only when an active attack hitbox overlaps a target hurtbox while the target is vulnerable.
- Exact health, damage, energy costs, cooldowns, movement speed, dodge invulnerability and block reduction: TBD (named tuning constants).
- Adaptation Points: a run resource earned through successful play such as counters. Intended effects are improved defence, attack effectiveness and energy recovery. Exact earn rates, caps and per-character values: TBD.
- All four Avengers must be able to finish all five encounters.

## Enemies and encounters

- Each encounter has its own enemy health, attack patterns and behaviour.
- Encounter 2 includes Ultron and drones as enemies.
- An encounter ends when its clear condition is met; the run then advances to the next encounter. Exact clear conditions and drone counts: TBD.
- Enemy tuning values are TBD and belong in exported configuration.

## AI companion

- Model: supervised MLP, 12 inputs → 24 hidden neurons (ReLU) → 12 hidden neurons (ReLU) → 5 outputs (softmax).
- Inputs: 12 live battlefield features extracted from the current game state. The feature list and order are one shared contract between training and JavaScript inference.
- Outputs in fixed index order: `0 ATTACK`, `1 DEFEND`, `2 INTERRUPT`, `3 EVADE`, `4 TEAM_COMBO`.
- Inference runs locally in JavaScript from JSON weights, biases and normalization parameters. No network request, remote API or paid service is used to make a decision.
- Independence: the companion chooses its action from the model's prediction for the current battlefield state. The player does not command it, and gameplay must not script its decisions or replace the model with fixed rules.
- Action legality: the companion controller only executes actions that are legal in the current state. If the top prediction is illegal, choose the highest-probability legal action. A legality mask must not encode tactical preferences.
- `TEAM_COMBO` is the companion's coordinated follow-up during a vulnerability window. Its exact trigger, legality condition and damage are TBD, but it must never let the companion win without the player.
- The HUD shows the companion's latest chosen action so its independence is visible.

## Doctor Doom teamwork rule

- Doctor Doom begins with a protective shield.
- While the shield is active, the player cannot defeat Doctor Doom alone. Player-only damage must never be enough to win the fight.
- The AI companion must independently initiate a successful `INTERRUPT`: the action is chosen by the model from live battlefield features and executed through the companion controller with no player command.
- A successful interrupt opens a temporary vulnerability window in which the shield is down and Doctor Doom can be damaged.
- The interrupt itself does not defeat Doctor Doom. The player must attack Doctor Doom during the vulnerability window, and defeating Doctor Doom must include player attacks landed during a window opened by an AI-initiated interrupt.
- If the window expires without the player landing an attack, the shield returns and Doctor Doom must be interrupted again.
- If the trained model does not choose `INTERRUPT` reliably, fix the dataset, features, labels or training. Never add a hard-coded, timed or random interrupt as a substitute.
- Shield behaviour, number of required windows, vulnerability duration and Doctor Doom's health are TBD.

## Victory and defeat

- Victory: Doctor Doom's health reaches zero through the teamwork sequence before the timer reaches zero.
- Defeat: the player's health reaches zero, or the 300-second timer reaches zero before Doctor Doom is defeated.
- The companion is not a defeat condition. Companion health, damage taken or downtime are TBD.
- Once victory or defeat is reached, the run ends immediately and later input or damage must not change the result.

## Open tuning decisions

These items must be defined in an approved tuning configuration before they are treated as fixed:

- Player, enemy and boss health, damage, energy costs and cooldowns.
- Adaptation Point earn rates and exact bonuses.
- Doctor Doom shield rules and the length and limits of vulnerability windows.
- Companion health or invulnerability, and whether Doctor Doom can target the companion.
- Pause behaviour, timer behaviour and mobile/touch controls.
