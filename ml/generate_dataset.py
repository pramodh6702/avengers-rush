"""Generate the synthetic dataset used to train the Doom companion MLP.

The 12 features describe the live Doctor Doom encounter. Labels come from a
heuristic expert policy that encodes sensible companion behaviour. The MLP
learns to imitate that policy from battlefield state rather than executing a
rule tree at runtime.

Usage:
    python ml/generate_dataset.py [--samples 6000] [--seed 42]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

FEATURE_NAMES = [
    "shield_active",
    "vulnerability_remaining",
    "player_health",
    "player_attacking",
    "player_near_doom",
    "companion_energy",
    "companion_ready",
    "doom_health",
    "doom_charging_attack",
    "incoming_projectile_threat",
    "teammate_combo_opportunity",
    "time_remaining",
]

ACTION_NAMES = ["ATTACK", "DEFEND", "INTERRUPT", "EVADE", "TEAM_COMBO"]

# Must mirror src/ai/features.js and src/ai/AIController.js.
MIN_ENERGY_INTERRUPT = 0.25
MIN_ENERGY_COMBO = 0.30
MIN_ENERGY_DEFEND = 0.12
MIN_ENERGY_EVADE = 0.12
MIN_ENERGY_ATTACK = 0.10

DEFAULT_SAMPLES = 6000
DEFAULT_SEED = 42
ROOT = Path(__file__).resolve().parent
DATASET_DIR = ROOT / "dataset"


def expert_action(row: np.ndarray) -> int:
    """Return the expert action index for one feature row."""
    (
        shield_active,
        _vulnerability_remaining,
        player_health,
        _player_attacking,
        _player_near_doom,
        energy,
        ready,
        _doom_health,
        doom_charging,
        threat,
        combo_opportunity,
        _time_remaining,
    ) = row

    # While the shield is up, breaking it is the priority unless an incoming
    # projectile demands an immediate evasive response.
    if shield_active >= 0.5:
        if ready >= 0.5 and energy >= MIN_ENERGY_INTERRUPT:
            if threat >= 0.80 and energy >= MIN_ENERGY_EVADE:
                return 3  # EVADE
            return 2  # INTERRUPT
        if threat >= 0.65 and ready >= 0.5 and energy >= MIN_ENERGY_EVADE:
            return 3  # EVADE
        return 1  # DEFEND

    # The shield is down: exploit the vulnerability window.
    if combo_opportunity >= 0.5 and ready >= 0.5 and energy >= MIN_ENERGY_COMBO:
        return 4  # TEAM_COMBO
    if threat >= 0.60 and ready >= 0.5 and energy >= MIN_ENERGY_EVADE:
        return 3  # EVADE
    if doom_charging >= 0.5 and player_health < 0.55 and energy >= MIN_ENERGY_DEFEND:
        return 1  # DEFEND
    if ready >= 0.5 and energy >= MIN_ENERGY_ATTACK:
        return 0  # ATTACK
    if doom_charging >= 0.5:
        return 1  # DEFEND
    return 0  # ATTACK


def build_episode(samples: int, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """Sample correlated battlefield states and label them with the expert."""
    shield_active = rng.random(samples) < 0.55
    vulnerability_remaining = np.where(~shield_active, rng.uniform(0.0, 1.0, samples), 0.0)
    player_health = np.clip(rng.beta(2.2, 2.0, samples), 0.05, 1.0)
    player_near_doom = rng.random(samples) < np.where(shield_active, 0.62, 0.72)
    player_attacking = rng.random(samples) < np.where(
        player_near_doom,
        np.where(~shield_active, 0.72, 0.40),
        0.12,
    )
    companion_energy = np.clip(rng.beta(2.2, 1.8, samples), 0.05, 1.0)
    companion_ready = rng.random(samples) < 0.72
    doom_health = np.clip(rng.beta(2.4, 1.7, samples), 0.04, 1.0)
    doom_charging_attack = rng.random(samples) < 0.38
    incoming_projectile_threat = np.where(
        rng.random(samples) < 0.35,
        rng.uniform(0.45, 1.0, samples),
        rng.uniform(0.0, 0.45, samples),
    )
    time_remaining = np.clip(rng.beta(1.6, 1.6, samples), 0.0, 1.0)
    teammate_combo_opportunity = (
        (~shield_active)
        & (vulnerability_remaining > 0.15)
        & player_attacking
        & player_near_doom
    ).astype(float)

    features = np.column_stack(
        [
            shield_active.astype(float),
            vulnerability_remaining,
            player_health,
            player_attacking.astype(float),
            player_near_doom.astype(float),
            companion_energy,
            companion_ready.astype(float),
            doom_health,
            doom_charging_attack.astype(float),
            incoming_projectile_threat,
            teammate_combo_opportunity,
            time_remaining,
        ]
    )
    labels = np.array([expert_action(row) for row in features], dtype=int)
    return features, labels


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=int, default=DEFAULT_SAMPLES)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    args = parser.parse_args()

    if args.samples < 200:
        raise SystemExit("--samples must be at least 200 for a meaningful split")

    rng = np.random.default_rng(args.seed)
    features, labels = build_episode(args.samples, rng)

    if features.shape != (args.samples, len(FEATURE_NAMES)):
        raise RuntimeError(f"Unexpected feature shape: {features.shape}")
    if not np.isfinite(features).all():
        raise RuntimeError("Generated features contain NaN or infinite values")

    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    frame = pd.DataFrame(features, columns=FEATURE_NAMES)
    frame["action"] = labels
    frame["action_name"] = [ACTION_NAMES[index] for index in labels]
    dataset_path = DATASET_DIR / "training_data.csv"
    frame.to_csv(dataset_path, index=False, float_format="%.6f")

    counts = {ACTION_NAMES[i]: int((labels == i).sum()) for i in range(len(ACTION_NAMES))}
    metadata = {
        "dataset": "avengers-rush-doom-companion",
        "version": 1,
        "seed": args.seed,
        "samples": args.samples,
        "featureNames": FEATURE_NAMES,
        "actionNames": ACTION_NAMES,
        "labelCounts": counts,
        "policyThresholds": {
            "minEnergyInterrupt": MIN_ENERGY_INTERRUPT,
            "minEnergyCombo": MIN_ENERGY_COMBO,
            "minEnergyDefend": MIN_ENERGY_DEFEND,
            "minEnergyEvade": MIN_ENERGY_EVADE,
            "minEnergyAttack": MIN_ENERGY_ATTACK,
        },
    }
    (DATASET_DIR / "dataset_metadata.json").write_text(
        json.dumps(metadata, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Wrote {dataset_path} ({args.samples} rows, {len(FEATURE_NAMES)} features)")
    print("Label counts:", counts)


if __name__ == "__main__":
    main()
