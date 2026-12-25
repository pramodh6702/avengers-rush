/**
 * FeatureExtractor.js
 * 
 * Extracts the 12 battlefield features from live game state,
 * matching the feature order defined in the Python training pipeline
 * and the ai-model.json normalization parameters.
 * 
 * Feature indices (matching src/ai/features.js convention):
 *   0: player_health_pct        - Player health / maxHp (0 to 1)
 *   1: ai_companion_health_pct  - AI companion health / maxHp (0 to 1)
 *   2: doom_health_pct          - Doctor Doom health / maxHp (0 to 1)
 *   3: ai_to_doom_dist          AI-to-Doom distance normalized (0=adjacent, 1=far)
 *   4: player_to_doom_dist      Player-to-Doom distance normalized (0=adjacent, 1=far)
 *   5: doom_attack_warning      Doom attack warning level (0=quiet, 1=about to attack)
 *   6: player_under_threat      Player under threat (binary: low health + close Doom + warning)
 *   7: ai_special_ready         AI special ability readiness (0=not charged, 1=fully charged)
 *   8: player_special_ready     Player special ability readiness (0=not charged, 1=fully charged)
 *   9: ai_energy                AI energy level (0 to 1)
 *   10: player_energy           Player energy level (0 to 1)
 *   11: doom_vulnerability_state Doom vulnerability state (0=not vulnerable, 1=vulnerable)
 */

export class FeatureExtractor {
  /**
   * Extract all 12 features from the game state object.
   * 
   * @param {Object} state - The current game state from window.__AVENGERS_RUSH__.getState()
   * @param {Object} state.player - Player object with hp, energy, etc.
   * @param {Object[]} state.enemies - Enemy array, enemies[0] is the current target
   * @param {Object} state.stage - Current stage/boss metadata
   * @returns {Float32Array} Array of 12 normalized feature values
   */
  extract(state) {
    if (!state || !state.player || !state.enemies || state.enemies.length === 0) {
      // Return zero features when game state is unavailable
      return new Float32Array(12);
    }

    const player = state.player;
    const enemy = state.enemies[0]; // Current Doom enemy
    const stage = state.stage || {};

    // 1. Player health percentage
    const playerHealthPct = player ? Math.max(0, Math.min(1, player.hp / (player.maxHp || 140))) : 0.5;

    // 2. AI companion health percentage (null when solo/pre-Doom)
    const aiCompanionHealthPct = state.ai && state.ai.health
      ? Math.max(0, Math.min(1, state.ai.health / (state.ai.maxHealth || 140)))
      : 0.5;

    // 3. Doctor Doom health percentage
    const doomHealthPct = enemy ? Math.max(0, Math.min(1, enemy.hp / (enemy.maxHp || 260))) : 0.5;

    // 4. AI-to-Doom distance (normalized 0=adjacent, 1=far away)
    const aiToDoomDist = this._normalizeDistance(
      state.ai ? state.ai.position : null,
      enemy ? enemy.position : null
    );

    // 5. Player-to-Doom distance
    const playerToDoomDist = this._normalizePlayerDistance(
      player ? player.position : null,
      enemy ? enemy.position : null
    );

    // 6. Doom attack warning (0=quiet, 1=about to attack)
    const doomAttackWarning = this._getDoomAttackWarning(enemy, stage);

    // 7. Player under threat (low health OR close Doom OR attack warning)
    const playerUnderThreat = (
      playerHealthPct < 0.4 ||
      playerToDoomDist < 0.3 ||
      doomAttackWarning > 0.7
    ) ? 1.0 : 0.0;

    // 8. AI special ability readiness (0=not ready, 1=fully charged)
    const aiSpecialReady = state.ai ? Math.max(0, Math.min(1, state.ai.specialCooldown / state.ai.specialMax)) : 0.0;

    // 9. Player special ability readiness
    const playerSpecialReady = player && player.specialMeter
      ? Math.max(0, Math.min(1, 1 - player.specialMeter.charge / player.specialMeter.max))
      : 0.0;

    // 10. AI energy level (0 to 1)
    const aiEnergy = state.ai ? Math.max(0, Math.min(1, state.ai.energy / state.ai.energyMax)) : 0.5;

    // 11. Player energy level (0 to 1)
    const playerEnergy = player ? Math.max(0, Math.min(1, player.energy / player.energyMax)) : 0.5;

    // 12. Doom vulnerability state (0=not vulnerable, 1=vulnerable)
    const doomVulnerabilityState = this._getDoomVulnerability(enemy, doomAttackWarning);

    return new Float32Array([
      playerHealthPct,
      aiCompanionHealthPct,
      doomHealthPct,
      aiToDoomDist,
      playerToDoomDist,
      doomAttackWarning,
      playerUnderThreat,
      aiSpecialReady,
      playerSpecialReady,
      aiEnergy,
      playerEnergy,
      doomVulnerabilityState,
    ]);
  }

  /**
   * Normalize distance between two points to [0, 1] range.
   * Closer = smaller number, farther = larger number.
   */
  _normalizeDistance(aiPos, doomPos) {
    if (!aiPos || !doomPos) return 0.5;
    const dx = aiPos.x - doomPos.x;
    const dy = aiPos.y - doomPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    // Approximate normalization: Avengers arena is ~1200 units wide
    // Doom typically engages at 200-800 units
    const normalized = Math.min(1.0, dist / 800);
    return normalized;
  }

  _normalizePlayerDistance(playerPos, doomPos) {
    if (!playerPos || !doomPos) return 0.8;
    const dx = playerPos.x - doomPos.x;
    const dy = playerPos.y - doomPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const normalized = Math.min(1.0, dist / 800);
    return normalized;
  }

  _getDoomAttackWarning(enemy, stage) {
    if (!enemy || !enemy.currentAttack) return 0.0;
    // Warning is based on enemy state: windup = 1 (attack coming), recovery = 0 (safe)
    const stateMap = { windup: 1.0, active: 0.8, recover: 0.3, idle: 0.0, stagger: 0.5 };
    return stateMap[enemy.state] || 0.0;
  }

  _getDoomVulnerability(enemy, attackWarning) {
    if (!enemy) return 0.0;
    // Doom is vulnerable when between attack cycles (not warning) 
    // or when player can interrupt
    if (attackWarning < 0.3) return 1.0; // Window open
    if (enemy.state === 'recover') return 0.7; // Slightly vulnerable after attack
    return 0.2; // Safe otherwise
  }
}