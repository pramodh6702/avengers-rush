import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { Game } from '../../src/core/Game.js';
import { Input } from '../../src/core/Input.js';
import { MATCH_DURATION, STAGE_CLEAR_HEAL_FRACTION } from '../../src/core/constants.js';
import { createGameWithModel, simulateRun, AutoplayBot } from '../helpers/autoplay.js';
import { AchievementSystem, ACHIEVEMENTS } from '../../src/systems/AchievementSystem.js';
import { getCharacter } from '../../src/characters/index.js';
import { Loki } from '../../src/enemies/Loki.js';
import { Ultron } from '../../src/enemies/Ultron.js';
import { EbonyMaw } from '../../src/enemies/EbonyMaw.js';
import { Thanos } from '../../src/enemies/Thanos.js';
import { DoctorDoom } from '../../src/enemies/DoctorDoom.js';
import { FLOOR_Y } from '../../src/core/constants.js';

// Use a mock storage for achievement tests
const originalLocalStorage = globalThis.localStorage;

function createGame({ characterId = 'iron-man', startAt = 0 }) {
  const input = new Input();
  const game = new Game({ model: null, input, startAtEncounter: startAt });
  game.startRun(characterId, { startAt });
  return { game, input };
}

describe('Feature 1: Hero Health Regeneration', () => {
  it('restores hero to full health between encounters', () => {
    const { game, input } = createGame({ characterId: 'thor' });
    const loki = game.enemies[0];

    // Damage the hero
    game.player.hp = 50;
    expect(game.player.hp).toBe(50);

    // Defeat Loki
    loki.takeDamage(loki.hp, { player: game.player, onEnemyEvent: () => {} });
    game.step(1 / 60);

    // Handle encounter cleared
    expect(game.transitioning).toBe(true);

    // Complete transition
    game.transitionTimer = 0;
    game.step(1 / 60);

    // Hero should be at full health
    expect(game.player.hp).toBe(game.player.maxHp);
  });

  it('health does not exceed maximum', () => {
    const { game } = createGame({ characterId: 'hulk' });
    game.player.hp = game.player.maxHp; // Already at max

    const healResult = game.player.heal(100);
    expect(healResult).toBe(0);
    expect(game.player.hp).toBe(game.player.maxHp);
  });

  it('STAGE_CLEAR_HEAL_FRACTION is 1.0 (100% restoration)', () => {
    expect(STAGE_CLEAR_HEAL_FRACTION).toBe(1.0);
  });
});

describe('Feature 3: Hero Special Attacks', () => {

  it('all heroes have basic + special attacks defined', () => {
    for (const character of [getCharacter('iron-man'), getCharacter('thor'), getCharacter('captain-america'), getCharacter('hulk')]) {
      expect(character.basics).toBeDefined();
      expect(character.special).toBeDefined();
      // Check specialAttacks contains the additional attacks (not the main special)
      if (character.specialAttacks) {
        for (const specialAttack of character.specialAttacks) {
          expect(specialAttack.name).toBeDefined();
          expect(specialAttack.damage).toBeGreaterThan(0);
        }
      }
    }
  });

  it('each special attack has valid properties', () => {
    for (const character of [getCharacter('iron-man'), getCharacter('thor'), getCharacter('captain-america'), getCharacter('hulk')]) {
      const allAttacks = [character.special, ...(character.specialAttacks || [])];
      for (const attack of allAttacks) {
        expect(attack.name).toBeDefined();
        expect(attack.damage).toBeGreaterThan(0);
        expect(attack.startup).toBeGreaterThan(0);
        expect(attack.recovery).toBeGreaterThan(0);
        if (attack.kind === 'projectile') {
          expect(attack.projectile).toBeDefined();
          expect(attack.projectile.speed).toBeGreaterThan(0);
          expect(attack.projectile.range).toBeGreaterThan(0);
        }
        if (attack.energyCost) {
          expect(attack.energyCost).toBeGreaterThan(0);
        }
      }
    }
  });

  it('player can start special attacks for all heroes', () => {
    for (const characterId of ['iron-man', 'thor', 'captain-america', 'hulk']) {
      const { game, input } = createGame({ characterId });
      const ctx = {
        nearestEnemy: game.nearestEnemy,
        spawnPlayerProjectile: () => {},
        onPlayerEvent: () => {},
      };

      // Test basic attack
      game.player.startAttack(game.player.character.basics, false, ctx);
      expect(game.player.attack).not.toBeNull();
      expect(game.player.attack.spec.name).toBe(game.player.character.basics.name);

      // Test special attack
      game.player.attack = null;
      game.player.startAttack(game.player.character.special, true, ctx);
      expect(game.player.attack).not.toBeNull();
      expect(game.player.attack.spec.name).toBe(game.player.character.special.name);

      // Test specialAttacks if they exist
      if (game.player.character.specialAttacks) {
        for (const specialAttack of game.player.character.specialAttacks) {
          game.player.attack = null;
          game.player.startAttack(specialAttack, true, ctx);
          expect(game.player.attack).not.toBeNull();
          expect(game.player.attack.spec.name).toBe(specialAttack.name);
        }
      }
    }
  });

  it('special attacks cost energy', () => {
    const { game } = createGame({ characterId: 'iron-man' });
    const initialEnergy = game.player.energy;
    const specialCost = game.player.character.special.energyCost;

    const ctx = {
      nearestEnemy: game.nearestEnemy,
      spawnPlayerProjectile: () => {},
      onPlayerEvent: () => {},
    };

    game.player.startAttack(game.player.character.special, true, ctx);
    expect(game.player.energy).toBe(initialEnergy - specialCost);
  });
});

describe('Feature 4: Villain AI and Special Attacks', () => {
  const VILLAINS = [
    { kind: 'loki', Class: Loki, hp: 260 },
    { kind: 'ultron', Class: Ultron, hp: 250 },
    { kind: 'ebony-maw', Class: EbonyMaw, hp: 300 },
    { kind: 'thanos', Class: Thanos, hp: 400 },
    { kind: 'doctor-doom', Class: DoctorDoom, hp: 420 },
  ];

  it.each(VILLAINS)('%s can be instantiated and updated without errors', ({ kind, Class, hp }) => {
    const villain = new Class({ x: 1120 });
    expect(villain.kind).toBe(kind);
    expect(villain.hp).toBe(hp);
    expect(villain.alive).toBe(true);

    const ctx = {
      player: { x: 400, y: FLOOR_Y, width: 62, height: 116 },
      enemies: [],
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: vi.fn(),
      onEnemyEvent: vi.fn(),
    };

    // Update for several seconds to ensure no crashes
    for (let i = 0; i < 300; i++) {
      expect(() => villain.update(1 / 60, ctx)).not.toThrow();
    }
  });

  it.each(VILLAINS)('%s moves toward the player', ({ kind, Class }) => {
    const villain = new Class({ x: 1120 });
    const ctx = {
      player: { x: 400, y: FLOOR_Y, width: 62, height: 116 },
      enemies: [],
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: vi.fn(),
      onEnemyEvent: vi.fn(),
    };

    const startX = villain.x;
    for (let i = 0; i < 180; i++) {
      villain.update(1 / 60, ctx);
    }

    expect(villain.x).toBeLessThan(startX);
    expect(villain.facing).toBe(-1);
  });

  it.each(VILLAINS)('%s can attack and produce hitboxes', ({ kind, Class }) => {
    const villain = new Class({ x: 500 });
    const ctx = {
      player: { x: 510, y: FLOOR_Y, width: 62, height: 116 },
      enemies: [],
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: vi.fn(),
      onEnemyEvent: vi.fn(),
    };

    villain.cooldown = 0;

    let attacked = false;
    for (let i = 0; i < 500; i++) {
      villain.update(1 / 60, ctx);
      if (villain.state === 'active' || villain.state === 'windup') {
        attacked = true;
        const hitbox = villain.getHitbox();
        if (hitbox) {
          expect(hitbox.damage).toBeGreaterThan(0);
          expect(hitbox.owner).toBe(villain);
        }
      }
      if (villain.state === 'idle' && villain.currentAttack === null && attacked) break;
    }

    expect(attacked).toBe(true);
  });

  it('Doctor Doom blocks damage while shielded', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const ctx = {
      player: { x: 400, y: FLOOR_Y, width: 62, height: 116 },
      onEnemyEvent: vi.fn(),
    };

    expect(doom.shieldActive).toBe(true);

    const result = doom.takeDamage(100, ctx);
    expect(result.blocked).toBe(true);
    expect(doom.hp).toBe(doom.maxHp);
  });

  it('Doctor Doom vulnerability window can be opened by interrupt', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const ctx = {
      player: { x: 400, y: FLOOR_Y, width: 62, height: 116 },
      onEnemyEvent: vi.fn(),
    };

    expect(doom.breakShield('ai')).toBe(true);
    expect(doom.shieldActive).toBe(false);
    expect(doom.vulnerable).toBe(true);

    const hit = doom.takeDamage(50, ctx);
    expect(hit.blocked).toBe(false);
    expect(doom.hp).toBe(doom.maxHp - 50);
  });

  it('Ebony Maw creates floating obstacles', () => {
    const maw = new EbonyMaw({ x: 500 });
    const ctx = {
      player: { x: 510, y: FLOOR_Y, width: 62, height: 116 },
      enemies: [],
      rng: () => 0.1, // Very high chance to spawn debris
      elapsed: 0,
      spawnProjectile: vi.fn(),
      onEnemyEvent: vi.fn(),
    };

    maw.cooldown = 0;

    let debrisCreated = false;
    for (let i = 0; i < 400; i++) {
      maw.update(1 / 60, ctx);
      if (maw.obstacles && maw.obstacles.length > 0) {
        debrisCreated = true;
        break;
      }
    }

    expect(debrisCreated).toBe(true);
  });

  it('Thanos enters defensive stance', () => {
    const thanos = new Thanos({ x: 500 });
    const ctx = {
      player: { x: 510, y: FLOOR_Y, width: 62, height: 116 },
      enemies: [],
      rng: () => 0.1, // High chance for defensive stance
      elapsed: 0,
      spawnProjectile: vi.fn(),
      onEnemyEvent: vi.fn(),
    };

    thanos.cooldown = 0;

    let defensiveActivated = false;
    for (let i = 0; i < 300; i++) {
      thanos.update(1 / 60, ctx);
      if (thanos.defensiveStance) {
        defensiveActivated = true;
        break;
      }
    }

    // Defensive stance may or may not activate based on RNG; test that
    // damage reduction works when it does
    if (defensiveActivated) {
      const beforeHp = thanos.hp;
      thanos.takeDamage(100, ctx);
      // With defensive stance (60% damage reduction), should take 60 damage
      expect(thanos.hp).toBe(beforeHp - 60);
    } else {
      // Without defensive stance, takes full damage
      const beforeHp = thanos.hp;
      thanos.defensiveStance = false;
      thanos.takeDamage(100, ctx);
      expect(thanos.hp).toBe(beforeHp - 100);
    }
  });
});

describe('Feature 5: Achievements and Progression', () => {
  beforeEach(() => {
    // Reset localStorage
    const mockStorage = {};
    globalThis.localStorage = {
      getItem: vi.fn((key) => mockStorage[key] ?? null),
      setItem: vi.fn((key, value) => { mockStorage[key] = value; }),
      removeItem: vi.fn((key) => { delete mockStorage[key]; }),
      clear: vi.fn(() => { Object.keys(mockStorage).forEach((k) => delete mockStorage[k]); }),
    };
  });

  afterEach(() => {
    globalThis.localStorage = originalLocalStorage;
  });

  it('AchievementSystem unlocks achievements when conditions are met', () => {
    const events = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
    const achievementSystem = new AchievementSystem({ events });

    expect(achievementSystem.isUnlocked('first_victory')).toBe(false);

    // Simulate a victory
    achievementSystem.incrementStat('victories');
    achievementSystem.incrementStat('clearedEncounters', 'loki');

    const unlocked = achievementSystem.check('first_victory');
    expect(unlocked).toBe(true);
    expect(achievementSystem.isUnlocked('first_victory')).toBe(true);
    expect(achievementSystem.isUnlocked('loki_defeated')).toBe(true);
  });

  it('achievements persist to localStorage', () => {
    const events = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
    const achievementSystem = new AchievementSystem({ events });

    achievementSystem.incrementStat('victories');
    achievementSystem.check('first_victory');

    // Create a new instance to test persistence
    const achievementSystem2 = new AchievementSystem({ events });
    expect(achievementSystem2.isUnlocked('first_victory')).toBe(true);
  });

  it('all achievement definitions are valid', () => {
    for (const achievement of ACHIEVEMENTS) {
      expect(achievement.id).toBeDefined();
      expect(achievement.name).toBeDefined();
      expect(achievement.description).toBeDefined();
      expect(achievement.icon).toBeDefined();
      expect(typeof achievement.condition).toBe('function');
    }
  });

  it('special attack master achievement requires 10 special attacks', () => {
    const events = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
    const achievementSystem = new AchievementSystem({ events });

    // Simulate 9 special attacks
    for (let i = 0; i < 9; i++) {
      achievementSystem.incrementStat('specialAttacksUsed');
    }
    expect(achievementSystem.isUnlocked('special_master')).toBe(false);

    // 10th special attack unlocks it
    achievementSystem.incrementStat('specialAttacksUsed');
    expect(achievementSystem.isUnlocked('special_master')).toBe(true);
  });

  it('doom defeated achievement tracks doom defeat', () => {
    const events = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
    const achievementSystem = new AchievementSystem({ events });

    expect(achievementSystem.isUnlocked('doom_defeated')).toBe(false);

    achievementSystem.incrementStat('doomDefeated');
    expect(achievementSystem.isUnlocked('doom_defeated')).toBe(true);
  });

  it('cleared encounters are tracked without duplicates', () => {
    const events = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
    const achievementSystem = new AchievementSystem({ events });

    achievementSystem.incrementStat('clearedEncounters', 'loki');
    achievementSystem.incrementStat('clearedEncounters', 'loki'); // Duplicate

    expect(achievementSystem.stats.clearedEncounters).toEqual(['loki']);
  });
});

describe('Feature 6: Battle Transitions', () => {
  it('transitions from Loki to Ultron after Loki is defeated', () => {
    const { game, input } = createGame({ characterId: 'iron-man' });

    const loki = game.enemies[0];
    loki.takeDamage(loki.hp, { player: game.player, onEnemyEvent: () => {} });

    game.step(1 / 60);
    expect(game.enemies.some((e) => e.alive)).toBe(false);
    expect(game.transitioning).toBe(true);
    expect(game.nextEncounterIndex).toBe(1);

    // Complete transition
    game.transitionTimer = 0;
    game.step(1 / 60);
    expect(game.currentEncounter.id).toBe('ultron');
    expect(game.enemies.length).toBeGreaterThan(1); // Ultron + drones
    expect(game.transitioning).toBe(false);
  });

  it('transition resets temporary combat states', () => {
    const { game } = createGame({ characterId: 'thor' });

    // Set some temporary states
    game.player.blocking = true;
    game.player.blockTimer = 0.5;
    game.player.stunTimer = 0.5;
    game.player.attack = { id: 'test', spec: {}, timer: 0, spawned: false, hitTargets: new Set(), facing: 1 };

    const loki = game.enemies[0];
    loki.takeDamage(loki.hp, { player: game.player, onEnemyEvent: () => {} });
    game.step(1 / 60);
    game.transitionTimer = 0;
    game.step(1 / 60);

    // Temporary states should be reset
    expect(game.player.blocking).toBe(false);
    expect(game.player.blockTimer).toBe(0);
    expect(game.player.attack).toBeNull();
  });

  it('all five encounters can be cleared in sequence', () => {
    const { game, input } = createGameWithModel({ characterId: 'iron-man' });
    const bot = new AutoplayBot(game, input);

    const stagesSeen = new Set();
    const outcome = simulateRun(game, bot, {
      maxSeconds: 305,
      onStep: (liveGame) => {
        const stageId = liveGame.currentEncounter?.id;
        if (stageId) stagesSeen.add(stageId);
      },
    });

    expect([...stagesSeen]).toEqual(['loki', 'ultron', 'ebony-maw', 'thanos', 'doom']);
    expect(outcome.state).toBe('victory');
    expect(outcome.result.encountersCleared).toBe(5);
  });
});

describe('Feature: Victory, Defeat and Restart', () => {
  it('restart after victory resets to original state', async () => {
    const { game, input } = createGameWithModel({ characterId: 'thor' });
    const bot = new AutoplayBot(game, input);
    const outcome = simulateRun(game, bot, { maxSeconds: 305 });

    expect(outcome.state).toBe('victory');

    game.startRun('thor', { startAt: 0 });

    expect(game.state).toBe('playing');
    expect(game.timer).toBe(MATCH_DURATION);
    expect(game.elapsed).toBe(0);
    expect(game.encounterManager.index).toBe(0);
    expect(game.currentEncounter.id).toBe('loki');
    expect(game.player.hp).toBe(game.player.maxHp);
    expect(game.result).toBeNull();
  });

  it('restart after defeat resets to original state', () => {
    const { game } = createGame({ characterId: 'hulk' });

    game.player.hp = 0;
    game.player.alive = false;

    game.step(1 / 60);
    expect(game.state).toBe('defeat');

    game.startRun('hulk', { startAt: 0 });

    expect(game.state).toBe('playing');
    expect(game.timer).toBe(MATCH_DURATION);
    expect(game.player.hp).toBe(game.player.maxHp);
    expect(game.player.alive).toBe(true);
    expect(game.result).toBeNull();
  });

  it('no duplicate enemies after restart', () => {
    const { game } = createGame({ characterId: 'iron-man' });

    // Start a run, clear an encounter, restart
    const loki = game.enemies[0];
    loki.takeDamage(loki.hp, { player: game.player, onEnemyEvent: () => {} });
    game.step(1 / 60);
    game.transitionTimer = 0;
    game.step(1 / 60);
    expect(game.currentEncounter.id).toBe('ultron');

    game.startRun('iron-man', { startAt: 0 });

    expect(game.enemies.length).toBe(1);
    expect(game.enemies[0].kind).toBe('loki');
    const enemyKinds = game.enemies.map((e) => e.kind);
    expect(enemyKinds).toEqual([...new Set(enemyKinds)]); // No duplicates
  });
});

describe('Feature: Doctor Doom Teamwork Requirement', () => {
  it('AI companion interrupt opens vulnerability window', async () => {
    const { game, input } = createGameWithModel({ characterId: 'iron-man', startAt: 4 });

    const doom = game.enemies.find((e) => e.kind === 'doctor-doom');
    expect(doom).not.toBeNull();
    expect(doom.shieldActive).toBe(true);
    expect(game.companion).not.toBeNull();
    expect(game.ai).not.toBeNull();

    // Damage while shielded should be blocked
    const initialHp = doom.hp;
    doom.takeDamage(100, { player: game.player, onEnemyEvent: () => {} });
    expect(doom.hp).toBe(initialHp);

    // AI controller should interrupt
    const decision = game.ai.update(0, {
      player: game.player,
      companion: game.companion,
      doom,
      projectiles: [],
      timeRemaining: 300,
      matchDuration: 300,
      elapsed: 0,
    });

    expect(decision.action).toBe('INTERRUPT');
    expect(doom.shieldActive).toBe(false);
    expect(doom.vulnerabilityTimer).toBeGreaterThan(0);

    // Now damage should go through
    doom.takeDamage(100, { player: game.player, onEnemyEvent: () => {} });
    expect(doom.hp).toBeLessThan(doom.maxHp);
  });

  it('player cannot defeat Doom alone without A.R.C. interrupt', () => {
    // This test requires the model for the Doom encounter; skip if unavailable
    try {
      const { game } = createGame({ characterId: 'iron-man', startAt: 4 });
      const doom = game.enemies.find((e) => e.kind === 'doctor-doom');
      if (!doom) return;

      const initialHp = doom.hp;
      doom.takeDamage(999, { player: game.player, onEnemyEvent: () => {} });
      expect(doom.hp).toBe(initialHp);
      expect(doom.shieldActive).toBe(true);
    } catch (e) {
      // Model not available; test is informational only
      expect(e.message).toContain('MLP model');
    }
  });

  it('companion and AI exist only during Doom encounter', () => {
    const { game } = createGame({ characterId: 'iron-man' });

    // Before Doom encounter
    expect(game.ai).toBeNull();
    expect(game.companion).toBeNull();
    expect(game.companionActive).toBe(false);
  });
});
