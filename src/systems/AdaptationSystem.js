import { ADAPTATION_MAX_POINTS } from '../core/constants.js';

export const ADAPTATION_PERKS = Object.freeze({
  defensePerPoint: 0.04,
  attackPerPoint: 0.05,
  energyRegenPerPoint: 0.08,
});

export const attackMultiplier = (points) => 1 + ADAPTATION_PERKS.attackPerPoint * points;
export const defenseMultiplier = (points) => 1 - ADAPTATION_PERKS.defensePerPoint * points;
export const energyRegenMultiplier = (points) => 1 + ADAPTATION_PERKS.energyRegenPerPoint * points;

/**
 * Tracks Adaptation Points earned through successful counters.
 * Each successful perfect block or perfect dodge improves defense, attack
 * effectiveness and energy recovery for the rest of the run.
 */
export class AdaptationSystem {
  constructor({ events = null, maxPoints = ADAPTATION_MAX_POINTS } = {}) {
    this.events = events;
    this.maxPoints = maxPoints;
    this.rewardedCounterIds = new Set();
    this.stats = {
      perfectBlocks: 0,
      perfectDodges: 0,
      pointsAwarded: 0,
      pointsWastedAtCap: 0,
    };
  }

  attackMultiplier(points) {
    return attackMultiplier(points);
  }

  defenseMultiplier(points) {
    return defenseMultiplier(points);
  }

  energyRegenMultiplier(points) {
    return energyRegenMultiplier(points);
  }

  /**
   * Register a successful counter. A single incoming attack can only award one
   * point, even if its hitbox overlaps the player for several frames.
   */
  registerCounter(player, { kind, attackId }) {
    if (!player || !player.alive || player.adaptationPoints >= this.maxPoints) return false;
    const key = attackId ?? `${kind}:${this.stats.pointsAwarded}:${this.rewardedCounterIds.size}`;
    if (this.rewardedCounterIds.has(key)) return false;
    this.rewardedCounterIds.add(key);

    player.adaptationPoints = Math.min(this.maxPoints, player.adaptationPoints + 1);
    if (kind === 'block') {
      this.stats.perfectBlocks += 1;
      player.counterStats.perfectBlocks += 1;
    } else {
      this.stats.perfectDodges += 1;
      player.counterStats.perfectDodges += 1;
    }
    this.stats.pointsAwarded += 1;
    player.lastCounterKind = kind;
    this.events?.emit('adaptation:point', {
      player,
      kind,
      points: player.adaptationPoints,
      attackId,
    });
    return true;
  }
}
