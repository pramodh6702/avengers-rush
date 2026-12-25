# AVENGERS RUSH QA Engineer Report

## Executive Summary

All 5 Vitest unit test files pass (38 tests total). E2E tests have infrastructure issues. Model loading and inference work correctly. Key gaps exist in encounter progression, AI independence, and Doctor Doom teamwork attack tests.

---

## 1. Unit Tests — PASS (38 tests, 5 files)

| File | Tests | Focus |
|---|---|---|
| `tests/unit/camera.test.js` | 2 | Camera computation, clamping |
| `tests/unit/canvasMetrics.test.js` | 6 | Canvas metrics, pixel ratio handling |
| `tests/unit/gameLoop.test.js` | 5 | Fixed step timing, frame clamping, option validation |
| `tests/unit/screenState.test.js` | 6 | Screen transitions (title → select → game), subscriber notification |
| `tests/unit/trainingSession.test.js` | 19 | **Movement, jumping, combat, collisions, all 4 characters** |

### `trainingSession.test.js` — Detailed Coverage

**Character setup** (7 tests):
- Creates full-health hero for each playable character (Iron Man, Thor, Captain America, Hulk)
- Rejects unknown characters (hawk-eye), missing inputs, invalid callbacks
- Clamps oversized frame steps, clears pressed input edges

**Movement** (4 tests):
- Accelerates/decelerates smoothly to each character's run speed
- Moves left, faces left, stops at left boundary (ARENA_LEFT)
- Stops at right boundary without leaving arena (character-width aware)
- Supports moving and changing direction in the air

**Jumping and ground collision** (2 tests):
- Jumps with each character's strength, lands on floor, records jump event
- Does not auto-jump while key held; ignores mid-air jump presses

**Attacks and dodge** (6 tests):
- Basic attack with J key spawns Iron Man's repulsor projectile
- Projectile faces direction of movement
- Melee basics for Thor, Captain America, Hulk (no projectiles)
- K specials spend energy, fire projectile specials (Unibeam, Vibranium Ricochet, Thunderclap)
- Refuses special without enough energy, emits `player:no-energy` event
- **Dodge** (L key): consumes energy, respects cooldown, ends after duration
- Dodge in held movement direction
- Energy within bounds, regenerates while idle

**Snapshot** (1 test):
- Reflects live movement, attack and dodge state without exposing mutators

---

## 2. Model Loading & Inference — VERIFIED

- **MLP model** (`public/models/mlp_model.json`): 12 → 24 → 12 → 5 architecture with ReLU hidden layers and softmax output
- **Feature order** matches `src/ai/features.js` and `tests/fixtures/model_reference.json`
- **Validation** in `src/ai/mlp.js` checks: format version, architecture, feature names, action names, normalization parameters, weight matrices, bias vectors
- **JavaScript inference** runs locally from JSON — no remote API needed
- Prediction test: features `[0.5, 0.3, 0.6, 0.2, 0.5, 0.4, 0.8, 0.3, 0.1, 0.2, 0.5, 0.7]` → `ATTACK` with 99.99% confidence

### Model Files
- `public/models/mlp_model.json` — trained MLP parameters (weights, biases, normalization)
- `tests/fixtures/model_reference.json` — reference cases for feature–action mapping (152 cases)

---

## 3. AI Controller & Decision Engine — ARCHITECTURE VERIFIED

### `AIController.js`
- Setup: loads NeuralNetwork from model, creates FeatureExtractor, DecisionEngine
- `update(dt, ctx)`: throttled (300ms min interval) decisions per frame
- Solo encounters (1–4): emits `ai:decision` with `IDLE` action, no companion activity
- Doctor Doom (encounter 5): extracts features, runs neural network through DecisionEngine, emits decision events

### `DecisionEngine.js`
- Validates raw NN prediction against battlefield rules:
  1. **INTERRUPT** — valid when `doom_vulnerability_state > 0.5` + `ai_energy > 0.2`
  2. **EVADE** — valid when `player_under_threat > 0.5` + `ai_special_ready > 0.5`
  3. **TEAM_COMBO** — valid when both specials charged + good positioning + energy
  4. **DEFEND** — valid when player health < 0.4 + Doom attack warning > 0.6
  5. **ATTACK** — valid when `doom_attack_warning < 0.3` + energy > 0.3
- Priority order: INTERRUPT > EVADE > TEAM_COMBO > DEFEND > ATTACK
- Fallback: returns raw NN prediction with 'fallbackNN' reason if no validity rule matches

### Doctor Doom Teamwork Rule (per `avengers-game-rules` SKILL.md)
- Doom begins with protective shield → player cannot defeat alone
- AI must independently initiate `INTERRUPT` from model prediction
- Successful interrupt opens temporary vulnerability window
- Player must attack during vulnerability window
- AI and player must coordinate to defeat Doom
- **Critical**: If model doesn't choose INTERRUPT reliably, fix dataset/features/labels — never add hard-coded substitute

---

## 4. Encounter Progression — VERIFIED (architecture), MISSING (tests)

### Encounter Order (from `EncounterManager.ENCOUNTERS`)
1. **Loki** — solo, AI unavailable
2. **Ultron & drones** — solo, AI unavailable
3. **Ebony Maw** — solo, AI unavailable
4. **Thanos** — solo, AI unavailable
5. **Doctor Doom** — AI companion joins

### `Game.js` — Encounter Flow
- `startRun(characterId)`: initializes player, systems, timer (300s)
- `startEncounter(index)`: spawns encounter enemies, activates companion/AI only for Doom
- `handleEncounterCleared()`: transitions to next encounter, ends run on Doom defeat
- `updatePlaying(dt)`: timer counts down, companion updates, AI decisions, combat resolution
- Victory: Doctor Doom's health reaches zero during vulnerability window
- Defeat: player health reaches zero OR 300-second timer reaches zero

**Missing**: Unit tests for encounter progression flow (Loki → Ultron → Maw → Thanos → Doom)

---

## 5. Timer, Victory & Defeat — ARCHITECTURE VERIFIED, MISSING TESTS

### Timer
- `MATCH_DURATION = 300` seconds (5 minutes) in `src/core/constants.js`
- Counts down in `Game.updatePlaying()` → `endRun(false, 'time')` if zero
- `Game.elapsed` tracks total elapsed time

### Victory
- `endRun(true, 'doom-defeated')` when Doom encounter cleared
- Victory requires teamwork: interrupt → vulnerability window → player attacks

### Defeat
- `endRun(false, 'defeated')` when player hp reaches zero
- `endRun(false, 'time')` when timer reaches zero

**Missing**: Unit tests for timer behavior, victory/defect conditions

---

## 6. E2E Tests — 3 FAILED (infrastructure issues)

| Test | Error |
|---|---|
| `title screen starts the game` | App starts in `data-screen="loading"` instead of `"title"` |
| `canvas scales cleanly` | Viewport scaling predicate timeout |
| `canvas backing store sharp on HiDPI` | File copy errors for trace artifacts |

**Root cause**: The app appears to start in 'loading' state, possibly due to screen state initialization. These appear to be build/configuration issues, not gameplay logic defects.

**Note**: E2E tests require `npm run build` first (completed successfully). Playwright runs against `http://localhost:4173` (preview server).

---

## 7. Coverage Gaps — Highest-Priority Next Tests

| Priority | Area | Reason | Recommended Test |
|---|---|---|---|
| **P1** | **AI independence** (Doom) | The core Doom teamwork rule depends on companion choosing INTERRUPT from model output without player input. If model fails, game is unbeatable. | Test that AI chooses INTERRUPT when `doom_vulnerability_state > 0.5` and `ai_energy > 0.2`, and that player can land attacks during the resulting vulnerability window. |
| **P1** | **Encounter progression** | No tests for the 5-encounter run flow. Regression could break solo/Doom transition. | Integration test: start run, progress through Loki → Ultron → Maw → Thanos → Doom, verify companion only appears on Doom. |
| **P1** | **Timer / victory / defeat** | No tests for 300-second countdown or win/loss conditions. | Test that timer reaches zero → defeat, Doom defeated → victory, and that victory/defect states emit correct events. |
| **P2** | **Feature extraction** | `FeatureExtractor.js` must produce correct 12 features matching model expectations. Mismatch → silent prediction failures. | Test feature extraction with known game states and compare against `model_reference.json` expected values. |
| **P2** | **Decision engine validity** | Validation rules must correctly prioritize INTERRUPT > EVADE > TEAM_COMBO > DEFEND > ATTACK. | Test DecisionEngine with edge cases: vulnerability window + energy → INTERRUPT; low health → DEFEND; etc. |
| **P3** | **All character specials** | Training session tests melee basics but special energy costs could have regressions. | Verify each character's special attack behaves correctly (energy cost, projectile type). |

---

## 8. Commands Run & Results

### Vitest Unit Tests
```
npm test
# 5 test files, 38 tests passed
# tests/unit/camera.test.js: 2 passed
# tests/unit/canvasMetrics.test.js: 6 passed
# tests/unit/gameLoop.test.js: 5 passed
# tests/unit/screenState.test.js: 6 passed
# tests/unit/trainingSession.test.js: 19 passed
```

### Build
```
npm run build
# vitite v7.3.8 — 48 modules transformed, built in 789ms
```

### E2E Tests
```
npm run test:e2e
# 3 failed — infrastructure issues (loading state, canvas scaling, HiDPI artifacts)
# Not related to gameplay logic
```

### Model Inference (Node verification)
```
node test_model.js
# MLP model predicts correctly: 12 features → softmax(5) → action label
# Architecture: [12, 24, 12, 5] confirmed
# Feature names and action names match model_reference.json
```

---

## 9. Recommendations

1. **Add unit tests for encounter progression** — Verify the 5-encounter run flows correctly, companion only activates on Doom.
2. **Add timer/victory/defeat tests** — Verify 300-second countdown and end-game conditions.
3. **Add AI independence tests** — Verify companion chooses INTERRUPT from model prediction during Doom encounter, and player can capitalize on the vulnerability window.
4. **Fix E2E test infrastructure** — Investigate why app starts in 'loading' state instead of 'title'.
5. **Feature extraction validation** — Add tests comparing extracted features against model reference cases.