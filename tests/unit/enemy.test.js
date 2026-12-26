import { describe, expect, it, vi } from 'vitest';
import { Enemy } from '../../src/enemies/Enemy.js';
import { DoctorDoom } from '../../src/enemies/DoctorDoom.js';
import { DOOM_VULNERABILITY_DURATION, FLOOR_Y } from '../../src/core/constants.js';

const PLAYER = Object.freeze({
  id: 'player-test',
  x: 700,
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
    spawnProjectile: vi.fn(),
    onEnemyEvent: vi.fn(),
    ...extra,
  };
}

class DummyEnemy extends Enemy {
  constructor() {
    super({
      kind: 'dummy',
      name: 'Dummy',
      x: 600,
      width: 60,
      height: 80,
      maxHp: 100,
      speed: 150,
      preferredRange: 120,
      initialCooldown: 0,
    });
    this.calls = [];
  }

  chooseAttack(context) {
    this.beginAttack(
      {
        name: 'jab',
        telegraph: 'slash',
        windup: 0.2,
        active: 0.1,
        recover: 0.15,
        cooldown: 0.5,
        damage: 10,
        knockback: 220,
        hitbox: { type: 'front', range: 100, height: 80, offsetX: 50, offsetY: 40 },
        onStart: () => this.calls.push('start'),
        onActive: () => this.calls.push('active'),
        onUpdate: () => this.calls.push('update'),
      },
      context,
    );
  }
}

describe('Enemy base contract', () => {
  it('runs the attack state machine windup -> active -> recover -> idle with active-only hitboxes', () => {
    const enemy = new DummyEnemy();
    const context = createContext();

    expect(enemy.alive).toBe(true);
    expect(enemy.state).toBe('idle');
    expect(enemy.hp).toBe(100);
    expect(enemy.bounds).toEqual({ x: 570, y: 520, w: 60, h: 80 });
    expect(enemy.getHitbox()).toBeNull();

    enemy.update(0.01, context);
    expect(enemy.state).toBe('windup');
    expect(enemy.currentAttack?.name).toBe('jab');
    expect(enemy.currentAttack?.windup).toBe(0.2);
    expect(enemy.calls).toEqual(['start']);
    expect(enemy.getHitbox()).toBeNull();

    enemy.update(0.18, context);
    expect(enemy.state).toBe('windup');
    enemy.update(0.03, context);
    expect(enemy.state).toBe('active');
    expect(enemy.stateTimer).toBe(0);
    expect(enemy.calls).toEqual(['start', 'active']);

    const hitbox = enemy.getHitbox();
    expect(hitbox).toMatchObject({
      owner: enemy,
      x: 600,
      y: 520,
      w: 100,
      h: 80,
      range: 100,
      height: 80,
      damage: 10,
    });
    expect(enemy.getAttackHitbox()).toEqual(hitbox);

    enemy.update(0.05, context);
    expect(enemy.state).toBe('active');
    expect(enemy.calls).toContain('update');
    enemy.update(0.06, context);
    expect(enemy.state).toBe('recover');
    expect(enemy.getHitbox()).toBeNull();

    enemy.update(0.16, context);
    expect(enemy.state).toBe('idle');
    expect(enemy.currentAttack).toBeNull();
    expect(enemy.cooldown).toBeCloseTo(0.5, 5);

    enemy.update(0.2, context);
    expect(enemy.state).toBe('idle');
    enemy.update(0.31, context);
    expect(enemy.state).toBe('windup');
  });

  it('supports movement, knockback, stagger, cancel and lethal damage', () => {
    const enemy = new DummyEnemy();
    enemy.x = 900;
    const context = createContext();

    enemy.moveToward({ ...PLAYER, x: 600 }, 0.2, 100, 200);
    expect(enemy.x).toBeCloseTo(860, 5);
    expect(enemy.facing).toBe(-1);

    const before = enemy.x;
    enemy.applyKnockback(300);
    enemy.update(0.05, context);
    expect(enemy.x).toBeGreaterThan(before);

    enemy.update(0.3, context);
    expect(['windup', 'active']).toContain(enemy.state);
    expect(enemy.stagger(0.4)).toBe(true);
    expect(enemy.state).toBe('stagger');
    expect(enemy.currentAttack).toBeNull();

    enemy.update(0.1, context);
    enemy.update(0.31, context);
    expect(enemy.state).toBe('idle');

    enemy.beginAttack({ name: 'cancel-me', windup: 1, active: 0.1, recover: 0.1, cooldown: 0.9 }, context);
    expect(enemy.cancelAttack({ cooldown: 0.6 })).toBe(true);
    expect(enemy.state).toBe('idle');
    expect(enemy.currentAttack).toBeNull();
    expect(enemy.cooldown).toBeGreaterThanOrEqual(0.6);

    const armored = new DummyEnemy();
    armored.superArmor = true;
    expect(armored.stagger(0.4)).toBe(false);
    expect(armored.state).toBe('idle');
    expect(armored.stagger(0.4, { force: true })).toBe(true);

    const result = enemy.takeDamage(30, context);
    expect(result).toEqual({ applied: 30, killed: false, blocked: false });
    expect(enemy.hp).toBe(70);
    expect(enemy.hitFlash).toBeGreaterThan(0);

    const lethal = enemy.takeDamage(100, context);
    expect(lethal).toEqual({ applied: 100, killed: true, blocked: false });
    expect(enemy.alive).toBe(false);
    expect(enemy.hp).toBe(0);
    expect(enemy.state).toBe('dead');
    expect(enemy.takeDamage(10, context)).toEqual({ applied: 0, killed: false, blocked: false });
  });
});

describe('Doctor Doom shield and interruption rules', () => {
  it('blocks all damage while shielded and only opens when breakShield is called', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const context = createContext();

    expect(doom.shieldActive).toBe(true);
    expect(doom.vulnerable).toBe(false);
    expect(doom.takeDamage(120, context)).toEqual({ applied: 0, killed: false, blocked: true });
    expect(doom.hp).toBe(doom.maxHp);

    expect(doom.breakShield('ai')).toBe(true);
    expect(doom.shieldActive).toBe(false);
    expect(doom.vulnerabilityTimer).toBe(DOOM_VULNERABILITY_DURATION);
    expect(doom.breakCount).toBe(1);
    expect(doom.vulnerable).toBe(true);
    expect(doom.lastShieldBreakSource).toBe('ai');

    // A second interrupt cannot refresh an open window.
    expect(doom.breakShield('ai')).toBe(false);

    const hit = doom.takeDamage(40, context);
    expect(hit).toEqual({ applied: 40, killed: false, blocked: false });
    expect(doom.hp).toBe(doom.maxHp - 40);
  });

  it('restores the shield when the vulnerability window expires and can be interrupted again', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const context = createContext();
    doom.breakShield('ai');
    doom.staggerDuration = 0.01;
    doom.stateTimer = 0;

    // Step just past the window; the shield must return and emit an event.
    doom.update(DOOM_VULNERABILITY_DURATION + 0.05, context);
    expect(doom.vulnerabilityTimer).toBe(0);
    expect(doom.shieldActive).toBe(true);
    expect(doom.vulnerable).toBe(false);
    expect(context.onEnemyEvent).toHaveBeenCalledWith('doom:shield-restored', { enemy: doom });
    expect(doom.takeDamage(50, context).blocked).toBe(true);

    expect(doom.breakShield('ai')).toBe(true);
    expect(doom.breakCount).toBe(2);
    expect(doom.shieldActive).toBe(false);
  });

  it('suppresses only a wind-up and reports whether cancellation succeeded', () => {
    const doom = new DoctorDoom({ x: 1130 });
    const context = createContext();
    expect(doom.suppressAttack()).toBe(false);

    doom.chooseAttack(context);
    expect(doom.state).toBe('windup');
    expect(doom.isChargingAttack()).toBe(true);
    expect(doom.suppressAttack()).toBe(true);
    expect(doom.state).toBe('idle');
    expect(doom.currentAttack).toBeNull();
    expect(doom.cooldown).toBeGreaterThanOrEqual(0.5);
  });
});
