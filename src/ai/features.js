import { clamp01 } from '../utils/math.js';

/**
 * Live Doctor Doom battlefield features. Order and meaning must match
 * ml/generate_dataset.py, ml/train_model.py and ml/export_model.py.
 */
export const FEATURE_NAMES = Object.freeze([
  'shield_active',
  'vulnerability_remaining',
  'player_health',
  'player_attacking',
  'player_near_doom',
  'companion_energy',
  'companion_ready',
  'doom_health',
  'doom_charging_attack',
  'incoming_projectile_threat',
  'teammate_combo_opportunity',
  'time_remaining',
]);

export const ACTIONS = Object.freeze(['ATTACK', 'DEFEND', 'INTERRUPT', 'EVADE', 'TEAM_COMBO']);

/** Energy gates mirrored by the Python expert policy. */
export const AI_MIN_ENERGY = Object.freeze({
  ATTACK: 0.1,
  DEFEND: 0.12,
  INTERRUPT: 0.25,
  EVADE: 0.12,
  TEAM_COMBO: 0.3,
});

export const AI_ACTION_COST = Object.freeze({
  ATTACK: 0.06,
  DEFEND: 0.1,
  INTERRUPT: 0.22,
  EVADE: 0.1,
  TEAM_COMBO: 0.28,
});

export const AI_ACTION_COOLDOWN = Object.freeze({
  ATTACK: 0.9,
  DEFEND: 1.8,
  INTERRUPT: 0.8,
  EVADE: 0.8,
  TEAM_COMBO: 1.6,
});

export const COMBO_WINDOW_DURATION = 3.0;
export const DEFEND_DURATION = 2.8;
export const EVADE_DURATION = 0.85;
export const PLAYER_NEAR_DISTANCE = 190;

/** Companion runtime tuning shared with the HUD and feature extraction. */
export const AI_INITIAL_ENERGY = 0.7;
export const AI_ENERGY_REGEN_PER_SECOND = 0.08;
export const AI_RETRY_DELAY_SECONDS = 0.2;

/**
 * Estimate the urgency of enemy projectiles heading toward the player or the
 * companion. Returns 0 when nothing is on course to hit within 0.75 seconds.
 */
export function computeIncomingThreat(projectiles, player, companion) {
  if (!projectiles || projectiles.length === 0) return 0;
  const targets = [player];
  if (companion) targets.push(companion);
  let threat = 0;

  for (const projectile of projectiles) {
    if (!projectile.alive || projectile.ownerTeam !== 'enemy') continue;
    for (const target of targets) {
      if (!target || target.alive === false) continue;
      const dx = target.x - projectile.x;
      if (Math.abs(projectile.vx) < 1) continue;
      if (Math.sign(dx) !== Math.sign(projectile.vx)) continue;
      const timeToImpact = dx / projectile.vx;
      if (timeToImpact <= 0 || timeToImpact > 0.75) continue;
      const targetCenterY = target.y - target.height * 0.5;
      const predictedY = projectile.y + projectile.vy * timeToImpact;
      const verticalReach = target.height * 0.5 + (projectile.radius || 12) + 35;
      if (Math.abs(predictedY - targetCenterY) > verticalReach) continue;
      const urgency = 1 - timeToImpact / 0.75;
      threat = Math.max(threat, 0.55 + 0.45 * urgency);
    }
  }
  return clamp01(threat);
}

export function playerIsNearDoom(player, doom) {
  if (!player || !doom || doom.hp <= 0) return false;
  return Math.abs(player.x - doom.x) <= PLAYER_NEAR_DISTANCE && Math.abs(player.y - doom.y) <= 80;
}

/**
 * Build the exact 12-value feature vector for the MLP from live game state.
 * All feature values are clamped to [0, 1].
 */
export function extractDoomFeatures(context) {
  const { player, companion, doom, projectiles = [], timeRemaining, matchDuration = 300 } = context;
  const shieldActive = doom.shieldActive && doom.hp > 0 ? 1 : 0;
  const vulnerabilityRemaining = doom.vulnerabilityTimer > 0
    ? clamp01(doom.vulnerabilityTimer / doom.vulnerabilityDuration)
    : 0;
  const playerAttacking = player.isAttackingRecently() ? 1 : 0;
  const playerNearDoom = playerIsNearDoom(player, doom) ? 1 : 0;
  const doomChargingAttack = doom.isChargingAttack() ? 1 : 0;
  const incomingProjectileThreat = computeIncomingThreat(projectiles, player, companion);
  const teammateComboOpportunity =
    !shieldActive && vulnerabilityRemaining > 0.15 && playerAttacking && playerNearDoom ? 1 : 0;

  return [
    shieldActive,
    clamp01(vulnerabilityRemaining),
    clamp01(player.hp / player.maxHp),
    playerAttacking,
    playerNearDoom,
    clamp01(companion.energy),
    companion.isReady() ? 1 : 0,
    clamp01(doom.hp / doom.maxHp),
    doomChargingAttack,
    incomingProjectileThreat,
    teammateComboOpportunity,
    clamp01(timeRemaining / matchDuration),
  ];
}
