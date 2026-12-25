import { describe, expect, it } from 'vitest';
import {
  ARENA_LEFT,
  ARENA_RIGHT,
  DODGE_COOLDOWN,
  DODGE_DURATION,
  DODGE_ENERGY_COST,
  DODGE_SPEED,
  FLOOR_Y,
  MAX_ENERGY,
} from '../../src/core/constants.js';
import { CHARACTERS, getCharacter } from '../../src/characters/index.js';
import { Input } from '../../src/core/Input.js';
import { MAX_SESSION_STEP_SECONDS, TrainingSession } from '../../src/core/TrainingSession.js';

const STEP = 1 / 60;
const PLAYER_WIDTH = { hulk: 76, default: 62 };

function createSession(characterId = 'iron-man', extra = {}) {
  const input = new Input();
  const events = [];
  const session = new TrainingSession({
    characterId,
    input,
    onEvent: (type, payload) => events.push({ type, payload }),
    ...extra,
  });
  return { input, events, session };
}

function advance(session, steps) {
  for (let i = 0; i < steps; i += 1) session.step(STEP);
}

function press(input, action, session) {
  input.setAction(action, true);
  session.step(STEP);
  input.setAction(action, false);
}

describe('TrainingSession — character setup', () => {
  it('creates a full-health hero for each playable character at the start point', () => {
    for (const character of CHARACTERS) {
      const { session } = createSession(character.id);
      const snapshot = session.getSnapshot();
      expect(snapshot.characterId).toBe(character.id);
      expect(snapshot.characterName).toBe(character.name);
      expect(snapshot.x).toBe(420);
      expect(snapshot.y).toBe(FLOOR_Y);
      expect(snapshot.hp).toBe(character.maxHp);
      expect(snapshot.maxHp).toBe(character.maxHp);
      expect(snapshot.grounded).toBe(true);
      expect(snapshot.facing).toBe(1);
      expect(snapshot.projectiles).toBe(0);
    }
  });

  it('rejects unknown characters, missing inputs and invalid callbacks', () => {
    expect(() => new TrainingSession({ characterId: 'hawkeye', input: new Input() })).toThrow();
    expect(() => new TrainingSession({ characterId: 'iron-man' })).toThrow(TypeError);
    expect(() => new TrainingSession({ characterId: 'iron-man', input: {}, onEvent: 5 })).toThrow();
    expect(() => new TrainingSession({ characterId: 'iron-man', input: new Input(), startX: Number.NaN })).toThrow(RangeError);
  });

  it('clamps oversized frame steps and clears pressed input edges', () => {
    const { input, session } = createSession('iron-man');
    const dt = session.step(10);
    expect(dt).toBe(MAX_SESSION_STEP_SECONDS);
    expect(session.step(0)).toBe(0);

    input.setAction('jump', true);
    expect(input.wasPressed('jump')).toBe(true);
    session.step(STEP);
    expect(input.wasPressed('jump')).toBe(false);
    expect(input.isDown('jump')).toBe(true);
  });
});

describe('TrainingSession — movement', () => {
  it('accelerates smoothly to each character\'s run speed and decelerates to rest', () => {
    for (const character of CHARACTERS) {
      const { input, session } = createSession(character.id);
      input.setAction('right', true);

      session.step(STEP);
      const firstStepVx = session.player.vx;
      expect(firstStepVx).toBeGreaterThan(0);
      expect(firstStepVx).toBeLessThan(character.moveSpeed);

      advance(session, 20);
      expect(session.player.vx).toBeCloseTo(character.moveSpeed, 5);
      expect(session.player.facing).toBe(1);

      const movedTo = session.player.x;
      expect(movedTo).toBeGreaterThan(420);

      input.setAction('right', false);
      session.step(STEP);
      expect(session.player.vx).toBeGreaterThan(0);
      expect(session.player.vx).toBeLessThan(character.moveSpeed);

      advance(session, 20);
      expect(session.player.vx).toBe(0);
      const stoppedAt = session.player.x;
      expect(stoppedAt).toBeGreaterThan(movedTo);
      expect(stoppedAt - movedTo).toBeLessThan(character.moveSpeed * 0.2);
      advance(session, 10);
      expect(session.player.x).toBe(stoppedAt);
    }
  });

  it('moves left, faces left, and stops at the left level boundary', () => {
    const { input, session } = createSession('captain-america');
    input.setAction('left', true);
    advance(session, 30);
    expect(session.player.facing).toBe(-1);
    expect(session.player.vx).toBeLessThan(0);
    expect(session.player.x).toBeLessThan(420);

    advance(session, 400);
    const halfWidth = PLAYER_WIDTH.default / 2;
    expect(session.player.x).toBeCloseTo(ARENA_LEFT + halfWidth, 6);
    expect(session.player.x).toBeGreaterThanOrEqual(ARENA_LEFT);
  });

  it('stops at the right level boundary without leaving the arena', () => {
    const { input, session } = createSession('hulk');
    input.setAction('right', true);
    advance(session, 700);
    const halfWidth = PLAYER_WIDTH.hulk / 2;
    expect(session.player.x).toBeCloseTo(ARENA_RIGHT - halfWidth, 6);
    expect(session.player.x).toBeLessThanOrEqual(ARENA_RIGHT);

    advance(session, 120);
    expect(session.player.x).toBeCloseTo(ARENA_RIGHT - halfWidth, 6);
  });

  it('supports moving and changing direction in the air', () => {
    const { input, session } = createSession('thor');
    input.setAction('left', true);
    advance(session, 12);
    const beforeJumpX = session.player.x;

    input.setAction('jump', true);
    session.step(STEP);
    input.setAction('jump', false);
    expect(session.player.grounded).toBe(false);

    input.setAction('left', false);
    input.setAction('right', true);
    // Air control first brakes the leftward momentum, then accelerates right.
    advance(session, 12);
    expect(session.player.x).toBeLessThan(beforeJumpX);
    advance(session, 14);
    expect(session.player.x).toBeGreaterThan(beforeJumpX);
    expect(session.player.grounded).toBe(false);
  });
});

describe('TrainingSession — jumping and ground collision', () => {
  it('jumps with each character\'s strength, lands on the floor and records the jump', () => {
    for (const character of CHARACTERS) {
      const { input, events, session } = createSession(character.id);
      input.setAction('jump', true);
      session.step(STEP);
      input.setAction('jump', false);

      expect(session.player.grounded).toBe(false);
      expect(session.player.vy).toBeLessThan(0);
      expect(events.some((event) => event.type === 'player:jump')).toBe(true);

      let highest = session.player.y;
      let landed = false;
      for (let i = 0; i < 120; i += 1) {
        session.step(STEP);
        highest = Math.min(highest, session.player.y);
        if (session.player.grounded) {
          landed = true;
          break;
        }
        expect(session.player.y).toBeLessThanOrEqual(FLOOR_Y);
      }

      expect(landed).toBe(true);
      expect(highest).toBeLessThan(FLOOR_Y - 100);
      expect(session.player.y).toBe(FLOOR_Y);
      expect(session.player.vy).toBe(0);
    }
  });

  it('does not auto-jump while the jump key stays held and ignores mid-air jump presses', () => {
    const { input, events, session } = createSession('iron-man');
    input.setAction('jump', true);
    advance(session, 90);
    expect(session.player.grounded).toBe(true);
    expect(events.filter((event) => event.type === 'player:jump')).toHaveLength(1);

    input.setAction('jump', false);
    input.setAction('jump', true);
    session.step(STEP);
    const vyAfterJump = session.player.vy;
    expect(vyAfterJump).toBeLessThan(0);
    input.setAction('jump', false);

    advance(session, 10);
    const vyBeforeSecondPress = session.player.vy;
    input.setAction('jump', true);
    session.step(STEP);
    expect(session.player.vy).toBeGreaterThan(vyBeforeSecondPress);
    expect(events.filter((event) => event.type === 'player:jump')).toHaveLength(2);
  });
});

describe('TrainingSession — attacks and dodge', () => {
  it('starts a basic attack with J and spawns Iron Man\'s repulsor projectile', () => {
    const { input, events, session } = createSession('iron-man');
    press(input, 'attack', session);
    expect(session.player.attack).not.toBeNull();
    expect(session.player.attack.spec.name).toBe('Repulsor Blast');
    expect(session.player.attack.isSpecial).toBe(false);
    expect(events.some((event) => event.type === 'player:attack')).toBe(true);

    advance(session, 8);
    expect(session.projectiles).toHaveLength(1);
    const projectile = session.projectiles[0];
    expect(projectile.style).toBe('repulsor');
    expect(projectile.special).toBe(false);
    expect(projectile.vx).toBeGreaterThan(0);
    expect(events.some((event) => event.type === 'player:projectile-fired')).toBe(true);

    advance(session, 70);
    expect(session.player.attack).toBeNull();
    expect(session.projectiles).toHaveLength(0);
  });

  it('faces the projectile in the direction the hero is moving', () => {
    const { input, session } = createSession('iron-man');
    input.setAction('left', true);
    advance(session, 10);
    input.setAction('left', false);
    press(input, 'attack', session);
    advance(session, 8);
    expect(session.player.facing).toBe(-1);
    expect(session.projectiles[0].vx).toBeLessThan(0);
  });

  it('starts melee basics for Thor, Captain America and Hulk without spawning projectiles', () => {
    for (const id of ['thor', 'captain-america', 'hulk']) {
      const { input, events, session } = createSession(id);
      press(input, 'attack', session);
      expect(session.player.attack?.spec.kind).toBe('melee');
      advance(session, 30);
      expect(session.projectiles).toHaveLength(0);
      expect(events.filter((event) => event.type === 'player:attack')).toHaveLength(1);
    }
  });

  it('spends energy for K specials and fires projectile specials at startup', () => {
    const { input, events, session } = createSession('iron-man');
    const energyBefore = session.player.energy;
    press(input, 'special', session);
    expect(session.player.attack?.isSpecial).toBe(true);
    expect(session.player.attack?.spec.name).toBe('Unibeam');
    expect(session.player.energy).toBeLessThanOrEqual(energyBefore - 35 + 0.2);

    advance(session, 24);
    expect(session.projectiles).toHaveLength(1);
    expect(session.projectiles[0].style).toBe('unibeam');
    expect(session.projectiles[0].pierce).toBe(true);
    expect(session.projectiles[0].special).toBe(true);
    expect(events.some((event) => event.type === 'player:projectile-fired')).toBe(true);
  });

  it('runs non-projectile specials for Thor, Captain America (shield) and Hulk', () => {
    const thor = createSession('thor');
    press(thor.input, 'special', thor.session);
    expect(thor.session.player.attack?.spec.name).toBe('Thunder Strike');
    advance(thor.session, 30);
    expect(thor.session.projectiles).toHaveLength(0);

    const cap = createSession('captain-america');
    press(cap.input, 'special', cap.session);
    expect(cap.session.player.attack?.spec.name).toBe('Vibranium Ricochet');
    advance(cap.session, 14);
    expect(cap.session.projectiles).toHaveLength(1);
    expect(cap.session.projectiles[0].style).toBe('shield');

    const hulk = createSession('hulk');
    press(hulk.input, 'special', hulk.session);
    expect(hulk.session.player.attack?.spec.name).toBe('Thunderclap');
    advance(hulk.session, 40);
    expect(hulk.session.projectiles).toHaveLength(0);
  });

  it('refuses a special without enough energy and emits a no-energy event', () => {
    const { input, events, session } = createSession('iron-man');
    session.player.energy = 10;
    press(input, 'special', session);
    expect(session.player.attack).toBeNull();
    expect(session.player.energy).toBeLessThan(10.5);
    expect(events.filter((event) => event.type === 'player:no-energy')).toHaveLength(1);
  });

  it('dodges with L, consumes energy, respects the cooldown and ends after its duration', () => {
    const { input, events, session } = createSession('captain-america');
    const energyBefore = session.player.energy;
    press(input, 'dodge', session);
    expect(session.player.isDodging()).toBe(true);
    expect(session.player.dodgeDirection).toBe(1);
    expect(session.player.energy).toBeLessThanOrEqual(energyBefore - DODGE_ENERGY_COST + 0.2);
    expect(events.some((event) => event.type === 'player:dodge')).toBe(true);

    session.step(STEP);
    expect(session.player.vx).toBeCloseTo(DODGE_SPEED, 5);

    advance(session, Math.ceil(DODGE_DURATION / STEP) + 1);
    expect(session.player.isDodging()).toBe(false);
    expect(session.player.vx).toBeLessThan(DODGE_SPEED);

    press(input, 'dodge', session);
    expect(session.player.isDodging()).toBe(false);
    expect(events.filter((event) => event.type === 'player:dodge')).toHaveLength(1);

    advance(session, Math.ceil(DODGE_COOLDOWN / STEP));
    press(input, 'dodge', session);
    expect(session.player.isDodging()).toBe(true);
    expect(events.filter((event) => event.type === 'player:dodge')).toHaveLength(2);
  });

  it('dodges in the held movement direction', () => {
    const { input, session } = createSession('hulk');
    input.setAction('left', true);
    advance(session, 4);
    input.setAction('dodge', true);
    session.step(STEP);
    expect(session.player.dodgeDirection).toBe(-1);
    session.step(STEP);
    expect(session.player.vx).toBeCloseTo(-DODGE_SPEED, 5);
  });

  it('keeps energy within bounds and regenerates while idle', () => {
    const { session } = createSession('thor');
    session.player.energy = MAX_ENERGY - 0.1;
    advance(session, 2);
    expect(session.player.energy).toBe(MAX_ENERGY);

    session.player.energy = 20;
    advance(session, 60);
    expect(session.player.energy).toBeGreaterThan(20);
    expect(session.player.energy).toBeLessThanOrEqual(MAX_ENERGY);
  });
});

describe('TrainingSession — snapshot', () => {
  it('reflects live movement, attack and dodge state without exposing mutators', () => {
    const character = getCharacter('iron-man');
    const { input, session } = createSession(character.id);
    input.setAction('right', true);
    advance(session, 6);
    const moving = session.getSnapshot();
    expect(moving.vx).toBeGreaterThan(0);
    expect(moving.facing).toBe(1);
    expect(moving.energy).toBeGreaterThan(55);

    press(input, 'attack', session);
    expect(session.getSnapshot().attacking).toBe(true);
    expect(session.getSnapshot().attackName).toBe('Repulsor Blast');
  });
});
