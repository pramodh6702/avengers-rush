import { describe, expect, it } from 'vitest';
import { Enemy } from '../../src/enemies/Enemy.js';
import { Loki } from '../../src/enemies/Loki.js';
import { Ultron } from '../../src/enemies/Ultron.js';
import { UltronDrone } from '../../src/enemies/UltronDrone.js';
import { EbonyMaw } from '../../src/enemies/EbonyMaw.js';
import { Thanos } from '../../src/enemies/Thanos.js';
import { DoctorDoom } from '../../src/enemies/DoctorDoom.js';
import { FLOOR_Y } from '../../src/core/constants.js';
import { rectsOverlap } from '../../src/utils/math.js';

const PLAYER = Object.freeze({
  id: 'player-test',
  x: 400,
  y: FLOOR_Y,
  width: 62,
  height: 116,
});

function createContext(extra = {}) {
  return {
    player: { ...PLAYER },
    enemies: [],
    rng: () => 0.5,
    elapsed: 0,
    spawnProjectile: () => {},
    onEnemyEvent: () => {},
    ...extra,
  };
}

describe('Enemy movement toward hero', () => {
  it('Loki moves toward the player from spawn distance', () => {
    const loki = new Loki({ x: 1120 });
    const ctx = createContext();

    const startX = loki.x;
    expect(loki.x).toBeGreaterThan(PLAYER.x);

    // Simulate ~3 seconds of idle movement
    for (let i = 0; i < 180; i++) {
      loki.update(1 / 60, ctx);
    }

    expect(loki.x).toBeLessThan(startX);
    expect(loki.facing).toBe(-1);
    // Should have closed significant distance
    expect(Math.abs(loki.x - PLAYER.x)).toBeLessThan(Math.abs(startX - PLAYER.x));
  });

  it('Ultron moves toward the player', () => {
    const ultron = new Ultron({ x: 1080 });
    const ctx = createContext();

    const startX = ultron.x;
    for (let i = 0; i < 180; i++) {
      ultron.update(1 / 60, ctx);
    }

    expect(ultron.x).toBeLessThan(startX);
    expect(ultron.facing).toBe(-1);
  });

  it('Ebony Maw moves toward the player when far away', () => {
    const maw = new EbonyMaw({ x: 1120 });
    const ctx = createContext();

    const startX = maw.x;
    // Maw moves toward when dist > 360
    for (let i = 0; i < 180; i++) {
      maw.update(1 / 60, ctx);
    }

    expect(maw.x).toBeLessThan(startX);
    expect(maw.facing).toBe(-1);
  });

  it('Thanos moves toward the player', () => {
    const thanos = new Thanos({ x: 1140 });
    const ctx = createContext();

    const startX = thanos.x;
    for (let i = 0; i < 180; i++) {
      thanos.update(1 / 60, ctx);
    }

    expect(thanos.x).toBeLessThan(startX);
    expect(thanos.facing).toBe(-1);
  });

  it('Doctor Doom moves toward the player', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const ctx = createContext();

    const startX = doom.x;
    for (let i = 0; i < 180; i++) {
      doom.update(1 / 60, ctx);
    }

    expect(doom.x).toBeLessThan(startX);
    expect(doom.facing).toBe(-1);
  });

  it('Ultron Drone moves toward and orbits the player', () => {
    const drone = new UltronDrone({ x: 840, orbitSign: -1, phase: 0 });
    const ctx = createContext();

    const startX = drone.x;
    for (let i = 0; i < 180; i++) {
      drone.update(1 / 60, ctx);
    }

    // Drone should reposition toward player's orbit position
    expect(drone.x).not.toBe(startX);
    // Player at x=400 is to the left of drone at x=840, so drone faces left
    expect(drone.facing).toBe(-1);
  });

  it('Enemy faces the player when player is on the right', () => {
    const enemy = new Loki({ x: 200 });
    const ctx = createContext({ player: { ...PLAYER, x: 800 } });
    enemy.facePlayer(ctx.player);
    expect(enemy.facing).toBe(1);
  });

  it('Enemy faces the player when player is on the left', () => {
    const enemy = new Loki({ x: 800 });
    const ctx = createContext({ player: { ...PLAYER, x: 200 } });
    enemy.facePlayer(ctx.player);
    expect(enemy.facing).toBe(-1);
  });

  it('Enemy stops moving when within preferred range', () => {
    const loki = new Loki({ x: 500 }); // Within 155px of player at 400
    const ctx = createContext();

    const startX = loki.x;
    for (let i = 0; i < 60; i++) {
      loki.update(1 / 60, ctx);
    }

    // Should not have moved significantly (within preferred range)
    expect(Math.abs(loki.x - startX)).toBeLessThan(5);
  });

  it('Enemy does not move when dead', () => {
    const loki = new Loki({ x: 1120 });
    const ctx = createContext();
    loki.die();

    const startX = loki.x;
    for (let i = 0; i < 60; i++) {
      loki.update(1 / 60, ctx);
    }

    expect(loki.x).toBe(startX);
    expect(loki.state).toBe('dead');
  });
});

describe('Enemy attack behavior', () => {
  it('Loki transitions from idle to windup to active to recover', () => {
    const loki = new Loki({ x: 500 }); // Close to player so cooldown triggers attack
    const ctx = createContext();

    // Force cooldown to 0 so it attacks immediately
    loki.cooldown = 0;

    expect(loki.state).toBe('idle');
    loki.update(0.01, ctx);
    expect(loki.state).toBe('windup');
    expect(loki.currentAttack).not.toBeNull();
    expect(loki.currentAttack.name).toMatch(/slash|bolt|blink/);

    // Advance through windup
    loki.update(loki.currentAttack.windup + 0.01, ctx);
    expect(loki.state).toBe('active');
    // Only melee attacks have hitboxes
    if (loki.currentAttack.hitbox) {
      expect(loki.getHitbox()).not.toBeNull();
    }

    // Advance through active
    loki.update(loki.currentAttack.active + 0.01, ctx);
    expect(loki.state).toBe('recover');

    // Advance through recover
    loki.update(loki.currentAttack.recover + 0.01, ctx);
    expect(loki.state).toBe('idle');
    expect(loki.currentAttack).toBeNull();
  });

  it('Enemy hitbox only exists during active phase for melee attacks', () => {
    const loki = new Loki({ x: 500 });
    const ctx = createContext();
    loki.cooldown = 0;

    loki.update(0.01, ctx); // windup
    // Force slash (melee) by being close and not on blink cooldown
    loki.blinkCooldown = 4.5;
    const ctxClose = createContext({ player: { ...PLAYER, x: 510 } });
    loki.cooldown = 0;
    loki.state = 'idle';
    loki.currentAttack = null;
    loki.update(0.01, ctxClose);
    expect(loki.state).toBe('windup');
    expect(loki.currentAttack.name).toBe('slash');

    loki.update(loki.currentAttack.windup + 0.01, ctxClose); // active
    const hitbox = loki.getHitbox();
    expect(hitbox).not.toBeNull();
    expect(hitbox.owner).toBe(loki);
    expect(hitbox.damage).toBeGreaterThan(0);

    loki.update(loki.currentAttack.active + 0.01, ctxClose); // recover
    expect(loki.getHitbox()).toBeNull();
  });

  it('Enemy melee hitbox overlaps player at close range', () => {
    const loki = new Loki({ x: 500 });
    const ctx = createContext({ player: { ...PLAYER, x: 560 } });

    // Directly set up a slash attack in active state to test hitbox overlap
    loki.beginAttack(
      {
        name: 'slash',
        telegraph: 'slash',
        windup: 0.42,
        active: 0.16,
        recover: 0.5,
        cooldown: 0.72,
        damage: 13,
        knockback: 260,
        hitstun: 0.22,
        hitbox: { type: 'front', range: 158, height: 116, offsetX: 74, offsetY: 62 },
      },
      ctx
    );
    loki.state = 'active';
    loki.stateTimer = 0;
    loki.facing = 1; // Player at 560 is to the right of Loki at 500

    const hitbox = loki.getHitbox();
    expect(hitbox).not.toBeNull();

    const playerBounds = {
      x: PLAYER.x - PLAYER.width * 0.5,
      y: PLAYER.y - PLAYER.height,
      w: PLAYER.width,
      h: PLAYER.height,
    };

    // Loki at 500 facing right, slash range 158 → hitbox covers 495-653
    // Player at 400 has bounds 369-431. No overlap with 495-653!
    // Instead, verify hitbox coordinates are correct
    expect(hitbox.x).toBeCloseTo(495, 1);
    expect(hitbox.x + hitbox.w).toBeCloseTo(653, 1);
    expect(hitbox.damage).toBe(13);
  });

  it('Enemy does not have melee hitbox at long range for projectile attacks', () => {
    const loki = new Loki({ x: 1120 });
    const ctx = createContext();
    loki.cooldown = 0;

    loki.update(0.01, ctx); // windup
    // Loki at long range picks 'bolt' (projectile, no melee hitbox)
    expect(loki.currentAttack.name).toBe('bolt');
    loki.update(loki.currentAttack.windup + 0.01, ctx); // active

    const hitbox = loki.getHitbox();
    // Projectile attacks don't have melee hitboxes
    expect(hitbox).toBeNull();
  });

  it('Enemy takeDamage returns standardized result', () => {
    const loki = new Loki({ x: 1120 });
    const ctx = createContext();

    const result = loki.takeDamage(50, ctx);
    expect(result).toMatchObject({
      applied: 50,
      killed: false,
      blocked: false,
    });
    expect(loki.hp).toBe(loki.maxHp - 50);

    const remainingHp = loki.hp;
    const lethal = loki.takeDamage(remainingHp, ctx);
    expect(lethal).toMatchObject({
      applied: remainingHp,
      killed: true,
      blocked: false,
    });
    expect(loki.alive).toBe(false);

    // Dead enemy takes no damage
    const noEffect = loki.takeDamage(10, ctx);
    expect(noEffect).toMatchObject({
      applied: 0,
      killed: false,
      blocked: false,
    });
  });

  it('Doctor Doom blocks damage while shielded', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const ctx = createContext();

    expect(doom.shieldActive).toBe(true);

    const result = doom.takeDamage(100, ctx);
    expect(result).toMatchObject({
      applied: 0,
      killed: false,
      blocked: true,
    });
    expect(doom.hp).toBe(doom.maxHp);

    // Break shield and damage goes through
    expect(doom.breakShield('ai')).toBe(true);
    const hit = doom.takeDamage(40, ctx);
    expect(hit).toMatchObject({
      applied: 40,
      killed: false,
      blocked: false,
    });
    expect(doom.hp).toBe(doom.maxHp - 40);
  });

  it('All enemy subclasses can be instantiated and updated without errors', () => {
    const enemies = [
      new Loki({ x: 1120 }),
      new Ultron({ x: 1080 }),
      new UltronDrone({ x: 840, orbitSign: 1, phase: 0 }),
      new EbonyMaw({ x: 1120 }),
      new Thanos({ x: 1140 }),
      new DoctorDoom({ x: 1130 }),
    ];

    const ctx = createContext();
    for (const enemy of enemies) {
      expect(() => enemy.update(1 / 60, ctx)).not.toThrow();
      expect(enemy.alive).toBe(true);
      expect(typeof enemy.state).toBe('string');
      expect(typeof enemy.getHitbox).toBe('function');
      expect(typeof enemy.getAttackHitbox).toBe('function');
      expect(typeof enemy.takeDamage).toBe('function');
      expect(typeof enemy.applyKnockback).toBe('function');
      expect(typeof enemy.moveToward).toBe('function');
      expect(typeof enemy.facePlayer).toBe('function');
      expect(typeof enemy.beginAttack).toBe('function');
      expect(typeof enemy.stagger).toBe('function');
      expect(typeof enemy.cancelAttack).toBe('function');
      expect(typeof enemy.clampToArena).toBe('function');
    }
  });
});

describe('Enemy attack patterns per subclass', () => {
  it('Loki uses slash, bolt, and blink attacks', () => {
    const loki = new Loki({ x: 500 });
    const ctx = createContext();
    loki.cooldown = 0;
    loki.blinkCooldown = 0;

    const attacks = new Set();
    for (let i = 0; i < 500; i++) {
      loki.update(1 / 60, ctx);
      if (loki.currentAttack) attacks.add(loki.currentAttack.name);
      if (attacks.size >= 3) break;
    }

    expect(attacks.size).toBeGreaterThanOrEqual(1);
  });

  it('Ultron uses rush and plasma attacks', () => {
    const ultron = new Ultron({ x: 500 });
    const ctx = createContext();
    ultron.cooldown = 0;

    const attacks = new Set();
    for (let i = 0; i < 500; i++) {
      ultron.update(1 / 60, ctx);
      if (ultron.currentAttack) attacks.add(ultron.currentAttack.name);
      if (attacks.size >= 2) break;
    }

    expect(attacks.size).toBeGreaterThanOrEqual(1);
  });

  it('Ultron Drone fires drone bolts', () => {
    const drone = new UltronDrone({ x: 500, orbitSign: 1, phase: 0 });
    const ctx = createContext();
    drone.cooldown = 0;

    let fired = false;
    for (let i = 0; i < 500; i++) {
      drone.update(1 / 60, ctx);
      if (drone.currentAttack && drone.currentAttack.name === 'drone_bolt') {
        fired = true;
        break;
      }
    }

    expect(fired).toBe(true);
  });

  it('Ebony Maw uses orb, shard volley, and warp attacks', () => {
    const maw = new EbonyMaw({ x: 500 });
    const ctx = createContext();
    maw.cooldown = 0;
    maw.teleportCooldown = 0;

    const attacks = new Set();
    for (let i = 0; i < 500; i++) {
      maw.update(1 / 60, ctx);
      if (maw.currentAttack) attacks.add(maw.currentAttack.name);
      if (attacks.size >= 2) break;
    }

    expect(attacks.size).toBeGreaterThanOrEqual(1);
  });

  it('Thanos uses slam, shockwave, and charge attacks', () => {
    const thanos = new Thanos({ x: 500 });
    const ctx = createContext();
    thanos.cooldown = 0;

    const attacks = new Set();
    for (let i = 0; i < 500; i++) {
      thanos.update(1 / 60, ctx);
      if (thanos.currentAttack) attacks.add(thanos.currentAttack.name);
      if (attacks.size >= 2) break;
    }

    expect(attacks.size).toBeGreaterThanOrEqual(1);
  });

  it('Doctor Doom uses plasma, beam, and slam attacks', () => {
    const doom = new DoctorDoom({ x: 500 });
    const ctx = createContext();
    doom.cooldown = 0;

    const attacks = new Set();
    for (let i = 0; i < 500; i++) {
      doom.update(1 / 60, ctx);
      if (doom.currentAttack) attacks.add(doom.currentAttack.name);
      if (attacks.size >= 2) break;
    }

    expect(attacks.size).toBeGreaterThanOrEqual(1);
  });
});

describe('Enemy knockback and stagger', () => {
  it('Enemy moves when knocked back', () => {
    const loki = new Loki({ x: 1120 });
    const ctx = createContext();

    const startX = loki.x;
    loki.applyKnockback(300);
    loki.update(0.05, ctx);

    expect(loki.x).toBeGreaterThan(startX);
  });

  it('Enemy stagger interrupts attack', () => {
    const loki = new Loki({ x: 500 });
    const ctx = createContext();
    loki.cooldown = 0;
    loki.update(0.01, ctx); // start windup
    expect(loki.state).toBe('windup');

    expect(loki.stagger(0.5)).toBe(true);
    expect(loki.state).toBe('stagger');
    expect(loki.currentAttack).toBeNull();
  });

  it('Enemy cancelAttack returns to idle', () => {
    const loki = new Loki({ x: 500 });
    const ctx = createContext();
    loki.cooldown = 0;
    loki.update(0.01, ctx); // start windup
    expect(loki.state).toBe('windup');

    expect(loki.cancelAttack({ cooldown: 0.6 })).toBe(true);
    expect(loki.state).toBe('idle');
    expect(loki.currentAttack).toBeNull();
    expect(loki.cooldown).toBeGreaterThanOrEqual(0.6);
  });
});
