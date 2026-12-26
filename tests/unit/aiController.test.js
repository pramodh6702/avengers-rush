import { describe, expect, it } from 'vitest';
import { AIController } from '../../src/ai/AIController.js';
import {
  ACTIONS,
  AI_ACTION_COOLDOWN,
  AI_ACTION_COST,
  AI_ENERGY_REGEN_PER_SECOND,
  AI_INITIAL_ENERGY,
  COMBO_WINDOW_DURATION,
  FEATURE_NAMES,
} from '../../src/ai/features.js';
import { LocalMLP } from '../../src/ai/mlp.js';
import { Companion } from '../../src/entities/Companion.js';
import { DoctorDoom } from '../../src/enemies/DoctorDoom.js';
import { EventEmitter } from '../../src/utils/EventEmitter.js';
import { FLOOR_Y } from '../../src/core/constants.js';
import { loadTestModel } from '../helpers/autoplay.js';

function createBattle({
  shieldActive = true,
  playerX = 980,
  playerAttacking = false,
  energy = AI_INITIAL_ENERGY,
} = {}) {
  const events = new EventEmitter();
  const emitted = [];
  for (const type of [
    'ai:attack',
    'ai:defend',
    'ai:interrupt',
    'ai:evade',
    'ai:combo-armed',
    'ai:combo-expired',
    'ai:decision',
  ]) {
    events.on(type, (payload) => emitted.push({ type, payload }));
  }
  const model = loadTestModel();
  const ai = new AIController({ model, events });
  ai.energy = energy;
  const companion = new Companion();
  const doom = new DoctorDoom({ x: 1130 });
  if (!shieldActive) {
    doom.shieldActive = false;
    doom.vulnerabilityTimer = 4;
    doom.state = 'idle';
  }
  const player = {
    id: 'player-test',
    team: 'player',
    alive: true,
    x: playerX,
    y: FLOOR_Y,
    width: 62,
    height: 116,
    hp: 120,
    maxHp: 140,
    isAttackingRecently: () => playerAttacking,
  };
  const context = {
    player,
    companion,
    doom,
    projectiles: [],
    timeRemaining: 300,
    matchDuration: 300,
    elapsed: 0,
  };
  return { ai, companion, doom, player, context, emitted };
}

describe('AIController local MLP companion', () => {
  it('is ready immediately from a local MLP instance and exposes the runtime contract', () => {
    const model = loadTestModel();
    expect(model).toBeInstanceOf(LocalMLP);
    const ai = new AIController({ model });

    expect(ai.model).toBe(model);
    expect(ai.energy).toBe(AI_INITIAL_ENERGY);
    expect(ai.cooldown).toBe(0);
    expect(ai.currentAction).toBeNull();
    expect(ai.comboArmTimer).toBe(0);
    expect(ai.isDefending()).toBe(false);
    expect(ai.isEvading()).toBe(false);
    expect(ai.isComboArmed()).toBe(false);
    expect(ai.lastDecision).toBeNull();
    expect(ai.stats).toMatchObject({
      decisions: 0,
      actions: 0,
      invalid: 0,
      attackCount: 0,
      defendCount: 0,
      evadeCount: 0,
      interruptCount: 0,
      comboLandedCount: 0,
      comboPrimedCount: 0,
    });

    expect(() => new AIController({ model: null })).toThrow(/requires a loaded local MLP/);
  });

  it('independently runs inference from live features and chooses INTERRUPT to break Doom shield', () => {
    const { ai, companion, doom, context, emitted } = createBattle();

    const decision = ai.update(1 / 60, context);

    expect(decision).toBe(ai.lastDecision);
    expect(decision.action).toBe('INTERRUPT');
    expect(decision.predictedAction).toBe('INTERRUPT');
    expect(decision.valid).toBe(true);
    expect(decision.reason).toBe('model');
    expect(decision.features).toHaveLength(FEATURE_NAMES.length);
    expect(decision.probabilities).toHaveLength(ACTIONS.length);
    expect(decision.probabilities.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 6);
    expect(decision.confidence).toBeGreaterThan(0.9);
    expect(decision.features[0]).toBe(1);

    expect(doom.shieldActive).toBe(false);
    expect(doom.vulnerabilityTimer).toBeGreaterThan(0);
    expect(doom.breakCount).toBe(1);
    expect(doom.lastShieldBreakSource).toBe('ai');
    // The interrupt itself never damages Doom; the player still has to strike.
    expect(doom.hp).toBe(doom.maxHp);

    expect(emitted.map((event) => event.type)).toEqual(['ai:interrupt']);
    expect(ai.stats.decisions).toBe(1);
    expect(ai.stats.actions).toBe(1);
    expect(ai.stats.interruptCount).toBe(1);
    expect(ai.cooldown).toBeCloseTo(AI_ACTION_COOLDOWN.INTERRUPT, 6);
    expect(ai.energy).toBeCloseTo(
      AI_INITIAL_ENERGY + AI_ENERGY_REGEN_PER_SECOND / 60 - AI_ACTION_COST.INTERRUPT,
      6,
    );
    expect(companion.energy).toBeCloseTo(ai.energy, 6);
    expect(companion.isReady()).toBe(false);

    // No legacy ai:decision side channel is emitted.
    expect(emitted.some((event) => event.type === 'ai:decision')).toBe(false);
  });

  it('uses the model probability ranking to arm a team combo during the vulnerability window', () => {
    const { ai, doom, companion, context, emitted } = createBattle({
      shieldActive: true,
      playerAttacking: true,
    });

    ai.update(0, context); // interrupt, cooldown 0.8
    expect(doom.shieldActive).toBe(false);
    expect(ai.isComboArmed()).toBe(false);

    // Still on cooldown: no new model query or action.
    const decisionsBefore = ai.stats.decisions;
    expect(ai.update(0.5, context)).toBeNull();
    expect(ai.stats.decisions).toBe(decisionsBefore);

    const decision = ai.update(0.31, context);
    expect(decision.action).toBe('TEAM_COMBO');
    expect(decision.features[FEATURE_NAMES.indexOf('teammate_combo_opportunity')]).toBe(1);
    expect(ai.isComboArmed()).toBe(true);
    expect(ai.comboArmTimer).toBeCloseTo(COMBO_WINDOW_DURATION, 5);
    expect(ai.stats.comboPrimedCount).toBe(1);
    expect(emitted.map((event) => event.type)).toEqual(['ai:interrupt', 'ai:combo-armed']);
    expect(companion.action).toBe('TEAM_COMBO');

    expect(ai.consumeCombo()).toBe(true);
    expect(ai.isComboArmed()).toBe(false);
    expect(ai.comboArmTimer).toBe(0);
    expect(ai.stats.comboLandedCount).toBe(1);
    expect(ai.consumeCombo()).toBe(false);
    expect(doom.hp).toBe(doom.maxHp);
  });

  it('expires an armed combo after its window and emits ai:combo-expired', () => {
    const { ai, context, emitted } = createBattle({ shieldActive: false, playerAttacking: true });
    const decision = ai.update(0, context);
    expect(decision.action).toBe('TEAM_COMBO');
    expect(ai.isComboArmed()).toBe(true);

    ai.update(COMBO_WINDOW_DURATION - 0.1, context);
    expect(ai.isComboArmed()).toBe(true);

    ai.update(0.11, context);
    expect(ai.isComboArmed()).toBe(false);
    expect(ai.comboArmTimer).toBe(0);
    expect(emitted.some((event) => event.type === 'ai:combo-expired')).toBe(true);
    expect(emitted.some((event) => event.type === 'ai:combo-armed')).toBe(true);
  });

  it('falls back to the highest-probability legal action when the top prediction is illegal', () => {
    const { ai, doom, context, emitted } = createBattle({ energy: 0.11 });

    const decision = ai.update(0, context);

    // The model's top pick is DEFEND, but 0.11 energy is below DEFEND's 0.12 gate.
    expect(decision.predictedAction).toBe('DEFEND');
    expect(decision.probabilities[ACTIONS.indexOf('DEFEND')]).toBeGreaterThan(
      decision.probabilities[ACTIONS.indexOf('ATTACK')],
    );
    expect(decision.action).toBe('ATTACK');
    expect(decision.valid).toBe(true);
    expect(decision.reason).toBe('fallback-energy');
    expect(decision.confidence).toBe(decision.probabilities[ACTIONS.indexOf('ATTACK')]);
    expect(ai.stats.invalid).toBe(1);
    expect(ai.stats.actions).toBe(1);
    expect(ai.stats.attackCount).toBe(1);
    expect(ai.energy).toBeCloseTo(0.11 - AI_ACTION_COST.ATTACK, 6);
    expect(doom.shieldActive).toBe(true);
    expect(emitted.map((event) => event.type)).toEqual(['ai:attack']);
    // Emitted ATTACK must not falsely claim suppression while Doom is idle.
    expect(emitted[0].payload.suppressed).toBe(false);
  });

  it('does not execute anything when no action is legal and retries after recharging', () => {
    const { ai, context, emitted } = createBattle({ energy: 0.05 });

    const decision = ai.update(0, context);

    expect(decision.action).toBe('DEFEND');
    expect(decision.valid).toBe(false);
    expect(decision.reason).toBe('energy');
    expect(ai.stats.invalid).toBe(1);
    expect(ai.stats.actions).toBe(0);
    expect(ai.energy).toBe(0.05);
    expect(emitted).toEqual([]);
    expect(ai.cooldown).toBeGreaterThan(0);

    // After recharging, the next legal model choice executes normally.
    const recovered = ai.update(1, context);
    expect(recovered.valid).toBe(true);
    expect(ai.stats.actions).toBe(1);
    expect(ai.energy).toBeGreaterThanOrEqual(0);
    expect(emitted.length).toBeGreaterThan(0);
  });

  it('treats a second TEAM_COMBO prediction as illegal while a combo is already armed', () => {
    const { ai, context, emitted } = createBattle({
      shieldActive: false,
      playerAttacking: true,
      energy: 0.9,
    });
    const armed = ai.update(0, context);
    expect(armed.action).toBe('TEAM_COMBO');
    expect(ai.isComboArmed()).toBe(true);

    ai.cooldown = 0;
    const next = ai.update(0, context);
    expect(next.predictedAction).toBe('TEAM_COMBO');
    expect(next.reason).toBe('fallback-combo-already-armed');
    expect(next.action).not.toBe('TEAM_COMBO');
    expect(ai.stats.invalid).toBe(1);
    expect(ai.stats.actions).toBe(2);
    expect(ai.isComboArmed()).toBe(true);
    expect(emitted.filter((event) => event.type === 'ai:combo-armed')).toHaveLength(1);
  });

  it('uses the model to pick legal DEFEND/EVADE/ATTACK actions and exposes their modes', () => {
    const shieldDown = createBattle({ shieldActive: false, playerAttacking: false });
    const attack = shieldDown.ai.update(0, shieldDown.context);
    expect(attack.action).toBe('ATTACK');
    expect(shieldDown.ai.currentAction).toBe('ATTACK');
    expect(shieldDown.emitted.map((event) => event.type)).toEqual(['ai:attack']);

    const lowHealth = createBattle({ shieldActive: false, playerAttacking: false });
    lowHealth.player.hp = 30;
    lowHealth.doom.state = 'windup';
    lowHealth.doom.currentAttack = { windup: 1, name: 'beam', hitbox: null };
    lowHealth.doom.facing = -1;
    lowHealth.player.x = 900;
    const defend = lowHealth.ai.update(0, lowHealth.context);
    expect(defend.action).toBe('DEFEND');
    expect(lowHealth.ai.isDefending()).toBe(true);
    expect(lowHealth.emitted.map((event) => event.type)).toEqual(['ai:defend']);

    const threat = {
      id: 'threat-1',
      alive: true,
      ownerTeam: 'enemy',
      x: 950,
      y: FLOOR_Y - 60,
      vx: 400,
      vy: 0,
      radius: 12,
      // 0.125s to impact with the player at x=1000 (high threat urgency).
    };
    const dodge = createBattle({ shieldActive: false, playerAttacking: false });
    dodge.player.x = 1000;
    dodge.context.projectiles = [threat];
    const evade = dodge.ai.update(0, dodge.context);
    expect(evade.action).toBe('EVADE');
    expect(dodge.ai.isEvading()).toBe(true);
    expect(dodge.emitted.map((event) => event.type)).toEqual(['ai:evade']);
  });

  it('suppresses Doom wind-up only when ATTACK is selected while Doom is charging', () => {
    const { ai, doom, context, emitted } = createBattle({ shieldActive: false, energy: 0.5 });
    doom.state = 'windup';
    doom.currentAttack = {
      name: 'beam',
      windup: 0.8,
      active: 0.2,
      recover: 0.5,
      cooldown: 1,
      hitbox: null,
      spec: { name: 'beam' },
    };
    const decision = ai.update(0, context);
    expect(decision.action).toBe('ATTACK');
    expect(doom.state).toBe('idle');
    expect(doom.currentAttack).toBeNull();
    expect(emitted[0]).toMatchObject({ type: 'ai:attack', payload: { suppressed: true } });
  });
});
