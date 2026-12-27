import {
  FLOOR_Y,
  MATCH_DURATION,
  STAGE_TRANSITION_SECONDS,
  STAGE_CLEAR_HEAL_FRACTION,
  STAGE_CLEAR_ENERGY_BONUS,
  REGENERATION_DURATION,
  MAX_STEP_DT,
} from './constants.js';
import { Input } from './Input.js';
import { getCharacter } from '../characters/index.js';
import { Player } from '../entities/Player.js';
import { Companion } from '../entities/Companion.js';
import { EncounterManager, ENCOUNTERS } from '../systems/EncounterManager.js';
import { AdaptationSystem } from '../systems/AdaptationSystem.js';
import { CombatSystem } from '../combat/CombatSystem.js';
import { Projectile } from '../combat/Projectile.js';
import { AIController } from '../ai/AIController.js';
import { AchievementSystem } from '../systems/AchievementSystem.js';
import { EventEmitter } from '../utils/EventEmitter.js';
import { clamp, createRng } from '../utils/math.js';

const IDLE_INPUT = Object.freeze({
  isDown: () => false,
  wasPressed: () => false,
});

/**
 * Headless game orchestrator. It owns the match state, actors and systems and
 * communicates with presentation layers (Canvas renderer, DOM screens, audio)
 * exclusively through its EventEmitter and public read-only state.
 */
export class Game {
  constructor({
    model = null,
    input = new Input(),
    events = new EventEmitter(),
    rng = null,
    rngSeed = 0x51f15e,
    startAtEncounter = 0,
  } = {}) {
    this.model = model;
    this.input = input;
    this.events = events;
    this.rngSeed = rngSeed;
    this.ownsRng = rng === null;
    this.rng = this.ownsRng ? createRng(rngSeed) : rng;
    this.startAtEncounter = startAtEncounter;

    this.state = 'idle';
    this.selectedCharacter = null;
    this.player = null;
    this.enemies = [];
    this.projectiles = [];
    this.companion = null;
    this.ai = null;

    this.adaptation = null;
    this.encounterManager = null;
    this.combat = null;
    this.achievements = null;

    this.timer = MATCH_DURATION;
    this.elapsed = 0;
    this.transitioning = false;
    this.transitionTimer = 0;
    this.nextEncounterIndex = 0;
    this.clearedEncounterIds = new Set();
    this.result = null;
    this.endingEmitted = false;
    this.doomDefeatWithoutTeamworkBlocked = 0;

    this.input.setActive(false);
  }

  get currentEncounter() {
    return this.encounterManager?.current ?? null;
  }

  get isDoomEncounter() {
    return this.currentEncounter?.isDoom === true;
  }

  get companionActive() {
    return this.companion !== null && this.ai !== null;
  }

  get nearestEnemy() {
    if (!this.player) return null;
    let best = null;
    let bestDistance = Infinity;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const distance = Math.abs(enemy.x - this.player.x);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = enemy;
      }
    }
    return best;
  }

  get bossEnemy() {
    return this.enemies.find((enemy) => enemy.boss) ?? null;
  }

  emit(type, payload) {
    this.events.emit(type, payload);
  }

  setState(nextState) {
    this.state = nextState;
    this.input.setActive(nextState === 'playing');
    this.emit('state:changed', { state: nextState });
  }

  startRun(characterId, { startAt = this.startAtEncounter } = {}) {
    // Drop any held/pressed input from the previous session so a fresh run
    // always starts from a clean control state.
    this.input.setActive(false);
    if (this.ownsRng) this.rng = createRng(this.rngSeed);
    this.ai?.destroy?.();

    this.selectedCharacter = getCharacter(characterId);
    this.player = new Player(this.selectedCharacter);
    this.enemies = [];
    this.projectiles = [];
    this.companion = null;
    this.ai = null;

    this.timer = MATCH_DURATION;
    this.elapsed = 0;
    this.transitioning = false;
    this.transitionTimer = 0;
    this.clearedEncounterIds = new Set();
    this.result = null;
    this.endingEmitted = false;

    this.adaptation = new AdaptationSystem({ events: this.events });
    this.encounterManager = new EncounterManager({ events: this.events });
    this.combat = new CombatSystem({ events: this.events, adaptation: this.adaptation });
    this.achievements = new AchievementSystem({ events: this.events });

    this.setState('playing');
    this.emit('run:started', { character: this.selectedCharacter });

    try {
      this.startEncounter(startAt);
    } catch (error) {
      this.setState('idle');
      throw error;
    }
  }

  startEncounter(index) {
    const encounterManager = this.encounterManager;
    if (!encounterManager) throw new Error('No active run');
    const enemies = encounterManager.start(index);

    if (encounterManager.isDoomEncounter) {
      if (!this.model) {
        throw new Error('The trained local MLP model is required for the Doctor Doom encounter');
      }
      this.companion = new Companion({ x: this.player.x - 90, y: FLOOR_Y - 138 });
      this.ai = new AIController({ model: this.model, events: this.events });
    } else {
      // Solo rule: A.R.C. is unavailable before Doctor Doom.
      this.companion = null;
      this.ai = null;
    }

    this.enemies = enemies;
    this.projectiles = [];
    this.transitioning = false;
    this.transitionTimer = 0;
    this.player.resetForStage({ x: 380 });
    this.player.facing = 1;
    // Extended invulnerability at encounter start so the villain cannot
    // attack before the battle officially begins (Feature 1/6).
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 1.5);

    this.emit('encounter:spawned', {
      index,
      encounter: encounterManager.current,
      enemies,
      companion: this.companion,
    });
    return enemies;
  }

  pause() {
    if (this.state !== 'playing') return false;
    this.setState('paused');
    this.emit('game:paused', {});
    return true;
  }

  resume() {
    if (this.state !== 'paused') return false;
    this.setState('playing');
    this.emit('game:resumed', {});
    return true;
  }

  togglePause() {
    if (this.state === 'playing') return this.pause();
    if (this.state === 'paused') return this.resume();
    return false;
  }

  quitToTitle() {
    if (this.state === 'playing' || this.state === 'paused') {
      this.emit('run:abandoned', { character: this.selectedCharacter });
    }
    this.ai?.destroy?.();
    this.transitioning = false;
    this.enemies = [];
    this.projectiles = [];
    this.companion = null;
    this.ai = null;
    this.result = null;
    this.setState('idle');
  }

  /** Called once per rendered frame by the browser loop or directly by tests. */
  step(rawDt) {
    const dt = clamp(Number(rawDt) || 0, 0, MAX_STEP_DT);
    try {
      if (this.state === 'playing' && this.input.wasPressed('pause')) {
        this.pause();
        return;
      }
      if (this.state !== 'playing') return;
      if (dt === 0) return;
      this.updatePlaying(dt);
    } finally {
      this.input.endFrame();
    }
  }

  updatePlaying(dt) {
    this.elapsed += dt;
    this.timer = Math.max(0, this.timer - dt);

    if (this.timer <= 0) {
      this.endRun(false, 'time');
      return;
    }

    this.encounterManager.update(dt);

    if (this.transitioning) {
      this.transitionTimer -= dt;
      this.player.update(dt, IDLE_INPUT, {});
      if (this.transitionTimer <= 0) {
        const nextIndex = this.nextEncounterIndex;
        this.startEncounter(nextIndex);
      }
      return;
    }

    const playerContext = {
      nearestEnemy: this.nearestEnemy,
      spawnPlayerProjectile: (player, spec, attack) => this.spawnPlayerProjectile(player, spec, attack),
      onPlayerEvent: (type, payload) => this.emit(`player:${type}`, payload),
    };

    this.player.update(dt, this.input, playerContext);

    if (this.companion) this.companion.update(dt, this.player);

    if (this.ai) {
      const doom = this.enemies.find((enemy) => enemy.kind === 'doctor-doom') ?? null;
      if (doom) {
        this.ai.update(dt, {
          player: this.player,
          companion: this.companion,
          doom,
          projectiles: this.projectiles,
          timeRemaining: this.timer,
          matchDuration: MATCH_DURATION,
          elapsed: this.elapsed,
        });
      }
    }

    const enemyContext = {
      player: this.player,
      enemies: this.enemies,
      rng: this.rng,
      elapsed: this.elapsed,
      spawnProjectile: (options) => this.spawnProjectile(options),
      onEnemyEvent: (type, payload) => this.emit(type, payload),
    };

    for (const enemy of this.enemies) {
      if (enemy.alive) enemy.update(dt, enemyContext);
    }

    this.combat.update(dt, {
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      companion: this.companion,
      ai: this.ai,
      rng: this.rng,
    });

    if (!this.player.alive) {
      this.endRun(false, 'defeated');
      return;
    }

    const enemiesRemain = this.enemies.some((enemy) => enemy.alive);
    if (!enemiesRemain) {
      this.handleEncounterCleared();
    }
  }

  handleEncounterCleared() {
    const encounter = this.currentEncounter;
    if (!encounter || this.transitioning) return;

    this.clearedEncounterIds.add(encounter.id);
    this.projectiles = [];
    this.encounterManager.markCleared();

    // Track cleared encounter for achievements (Feature 5)
    if (this.achievements) {
      this.achievements.incrementStat('clearedEncounters', encounter.id);
    }

    if (encounter.isDoom) {
      if (this.achievements) {
        this.achievements.incrementStat('doomDefeated');
        this.achievements.incrementStat('victories');
      }
      this.endRun(true, 'doom-defeated');
      return;
    }

    // Full health regeneration between encounters (Feature 1)
    const healed = this.player.heal(this.player.maxHp - this.player.hp);
    this.player.gainEnergy(STAGE_CLEAR_ENERGY_BONUS);
    this.emit('encounter:recovery', {
      healed,
      energy: STAGE_CLEAR_ENERGY_BONUS,
      encounter,
      fullRegeneration: true,
    });

    // Reset temporary combat states for the next battle
    this.player.attack = null;
    this.player.blocking = false;
    this.player.blockTimer = 0;
    this.player.dodgeElapsed = -1;
    this.player.dodgeCooldown = 0;
    this.player.stunTimer = 0;
    this.player.hurtInvuln = 0;
    this.player.invulnTimer = REGENERATION_DURATION;
    this.player.basicBuffer = 0;
    this.player.specialBuffer = 0;
    this.player.special2Buffer = 0;
    this.player.special3Buffer = 0;

    this.transitioning = true;
    this.transitionTimer = STAGE_TRANSITION_SECONDS;
    this.nextEncounterIndex = this.encounterManager.index + 1;
    this.emit('stage:transition', {
      nextIndex: this.nextEncounterIndex,
      nextEncounter: ENCOUNTERS[this.nextEncounterIndex] ?? null,
      delay: STAGE_TRANSITION_SECONDS,
      regenerationDuration: REGENERATION_DURATION,
    });
  }

  /** Called by App after a villain intro completes to proceed with the transition. */
  proceedWithTransition() {
    if (!this.transitioning) return;
    // Transition timer will handle starting the next encounter on the next tick.
  }

  endRun(victory, reason) {
    if (this.state !== 'playing') return;
    const result = {
      victory,
      reason,
      characterId: this.selectedCharacter?.id ?? null,
      characterName: this.selectedCharacter?.name ?? '',
      elapsed: this.elapsed,
      timeRemaining: this.timer,
      encountersCleared: this.clearedEncounterIds.size,
      adaptationPoints: this.player?.adaptationPoints ?? 0,
      playerStats: this.player ? { ...this.player.stats, ...this.player.counterStats } : {},
      aiStats: this.ai ? { ...this.ai.stats } : null,
      shieldBreaks: this.enemies.find((enemy) => enemy.kind === 'doctor-doom')?.breakCount ?? 0,
      doomDefeated: victory,
    };
    this.result = result;
    this.setState(victory ? 'victory' : 'defeat');
    this.emit('run:ended', result);
  }

  spawnPlayerProjectile(player, spec, attack) {
    const projectileSpec = spec.projectile;
    const originX = player.x + attack.facing * 44;
    const originY = player.y - (projectileSpec.originY ?? 76);
    // Light aim assist toward the nearest enemy in front so straight shots can
    // reach hovering targets (Ultron drones, Ebony Maw) as well as grounded foes.
    let aimVx = attack.facing * projectileSpec.speed;
    let aimVy = 0;
    const aimTarget = this.nearestEnemy;
    if (aimTarget && aimTarget.alive) {
      const dx = (aimTarget.x - originX) * attack.facing;
      if (dx > 0 && dx <= projectileSpec.range * 1.05) {
        const slope = clamp((aimTarget.centerY - originY) / Math.max(70, dx), -0.55, 0.55);
        const magnitude = Math.hypot(1, slope);
        aimVx = (attack.facing * projectileSpec.speed) / magnitude;
        aimVy = (projectileSpec.speed * slope) / magnitude;
      }
    }
    const projectile = new Projectile({
      ownerId: player.id,
      ownerTeam: 'player',
      owner: player,
      x: originX,
      y: originY,
      vx: aimVx,
      vy: aimVy,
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

  spawnProjectile(options) {
    if (!options?.owner) throw new Error('Projectiles require an owner');
    const projectile = new Projectile({
      ...options,
      ownerId: options.owner.id,
      ownerTeam: options.owner.team,
    });
    this.projectiles.push(projectile);
    return projectile;
  }
}
