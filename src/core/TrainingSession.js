import { MAX_ENERGY } from './constants.js';
import { getCharacter } from '../characters/index.js';
import { Player } from '../entities/Player.js';
import { Projectile } from '../combat/Projectile.js';
import { clamp } from '../utils/math.js';

export const TRAINING_START_X = 420;
export const MAX_SESSION_STEP_SECONDS = 0.05;

function requireInput(input) {
  if (
    !input ||
    typeof input.isDown !== 'function' ||
    typeof input.wasPressed !== 'function' ||
    typeof input.endFrame !== 'function'
  ) {
    throw new TypeError('TrainingSession requires an Input-compatible controller');
  }
}

/**
 * Single-player training session for the character/movement milestone. It
 * reuses the existing Player physics, attacks and dodge together with the
 * Projectile model, but deliberately leaves out enemies, combat resolution,
 * the match timer and any AI/ML systems.
 */
export class TrainingSession {
  constructor({ characterId, input, startX = TRAINING_START_X, onEvent = null } = {}) {
    requireInput(input);
    if (onEvent !== null && typeof onEvent !== 'function') {
      throw new TypeError('TrainingSession onEvent must be a function or null');
    }
    if (!Number.isFinite(startX)) {
      throw new RangeError('TrainingSession startX must be a finite number');
    }

    this.character = getCharacter(characterId);
    this.input = input;
    this.onEvent = onEvent;
    this.elapsed = 0;

    this.player = new Player(this.character);
    this.player.resetForStage({ x: startX });
    this.projectiles = [];

    this.context = {
      nearestEnemy: null,
      spawnPlayerProjectile: (player, spec, attack) =>
        this.spawnPlayerProjectile(player, spec, attack),
      onPlayerEvent: (type, payload) => this.emit(`player:${type}`, payload),
    };
  }

  emit(type, payload) {
    if (!this.onEvent) return;
    try {
      this.onEvent(type, payload);
    } catch (error) {
      console.error(`[TrainingSession] listener for "${type}" failed`, error);
    }
  }

  /**
   * Advances the simulation by one clamped step and clears one-frame input
   * edges, mirroring Game.step() so keyboard actions never double-fire.
   */
  step(rawDt) {
    const dt = clamp(Number(rawDt) || 0, 0, MAX_SESSION_STEP_SECONDS);
    try {
      if (dt > 0) {
        this.elapsed += dt;
        this.player.update(dt, this.input, this.context);
        for (const projectile of this.projectiles) projectile.update(dt);
        if (this.projectiles.length > 0) {
          this.projectiles = this.projectiles.filter((projectile) => projectile.alive);
        }
      }
    } finally {
      this.input.endFrame();
    }
    return dt;
  }

  spawnPlayerProjectile(player, spec, attack) {
    const projectileSpec = spec.projectile;
    const originX = player.x + attack.facing * 44;
    const originY = player.y - (projectileSpec.originY ?? 76);
    const projectile = new Projectile({
      ownerId: player.id,
      ownerTeam: 'player',
      owner: player,
      x: originX,
      y: originY,
      vx: attack.facing * projectileSpec.speed,
      vy: 0,
      radius: projectileSpec.radius,
      hitWidth: projectileSpec.hitWidth ?? null,
      hitHeight: projectileSpec.hitHeight ?? null,
      damage: spec.damage,
      energyGain: spec.energyGain ?? 0,
      range: projectileSpec.range,
      life: projectileSpec.range / projectileSpec.speed + 0.25,
      color: projectileSpec.color,
      glow: projectileSpec.glow,
      style: projectileSpec.style,
      pierce: projectileSpec.pierce ?? false,
      maxHits: projectileSpec.maxHits ?? 1,
      spin: projectileSpec.spin ?? false,
      knockback: spec.knockback ?? 180,
      hitstun: spec.hitstun ?? 0.15,
      sourceName: spec.name,
      special: attack.isSpecial,
    });
    this.projectiles.push(projectile);
    this.emit('player:projectile-fired', {
      projectile,
      characterId: player.characterId,
      isSpecial: attack.isSpecial,
    });
    return projectile;
  }

  /** Read-only summary used by UI and QA. */
  getSnapshot() {
    const { player } = this;
    return {
      characterId: this.character.id,
      characterName: this.character.name,
      x: player.x,
      y: player.y,
      vx: player.vx,
      vy: player.vy,
      facing: player.facing,
      grounded: player.grounded,
      hp: player.hp,
      maxHp: player.maxHp,
      energy: player.energy,
      maxEnergy: MAX_ENERGY,
      blocking: player.isBlocking(),
      dodging: player.isDodging(),
      attacking: player.attack !== null,
      attackName: player.attack?.spec.name ?? null,
      attackKind: player.attack?.spec.kind ?? null,
      projectiles: this.projectiles.length,
      elapsed: this.elapsed,
    };
  }
}
