import { LocalMLP } from './mlp.js';
import {
  AI_ACTION_COOLDOWN,
  AI_ACTION_COST,
  AI_INITIAL_ENERGY,
  AI_ENERGY_REGEN_PER_SECOND,
  AI_MIN_ENERGY,
  AI_RETRY_DELAY_SECONDS,
  COMBO_WINDOW_DURATION,
  DEFEND_DURATION,
  EVADE_DURATION,
  extractDoomFeatures,
} from './features.js';

const ACTION_TIMER_BY_ACTION = Object.freeze({
  ATTACK: 0.34,
  DEFEND: 0.6,
  INTERRUPT: 0.7,
  EVADE: 0.5,
  TEAM_COMBO: 0.7,
});

function clamp01(value) {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/**
 * A.R.C. (Autonomous Response Construct) companion controller.
 *
 * Every action is chosen by the local supervised MLP loaded from JSON. The
 * controller extracts the 12 canonical battlefield features, runs pure
 * JavaScript inference and executes only the action the model selected when it
 * is legal. If the model's top prediction is blocked by the current state
 * (energy, shield, or vulnerability rules), the controller falls back to the
 * highest-probability legal action instead; the mask encodes legality only,
 * never tactical preferences.
 */
export class AIController {
  constructor({ model = null, events = null, onDecision = null } = {}) {
    if (!model) throw new Error('AIController requires a loaded local MLP model');
    this.model = model instanceof LocalMLP ? model : LocalMLP.fromJSON(model);
    this.events = events;
    this.onDecision = typeof onDecision === 'function' ? onDecision : null;
    this.actionNames = [...this.model.actionNames];

    this.energy = AI_INITIAL_ENERGY;
    this.cooldown = 0;
    this.currentAction = null;
    this.actionTimer = 0;
    this.defendTimer = 0;
    this.evadeTimer = 0;
    this.comboArmed = false;
    this.comboArmTimer = 0;
    this.lastDecision = null;
    this.destroyed = false;

    this.stats = {
      decisions: 0,
      actions: 0,
      invalid: 0,
      attackCount: 0,
      defendCount: 0,
      evadeCount: 0,
      interruptCount: 0,
      comboLandedCount: 0,
      comboPrimedCount: 0,
    };
  }

  emit(type, payload) {
    this.events?.emit(type, payload);
  }

  isDefending() {
    return this.defendTimer > 0;
  }

  isEvading() {
    return this.evadeTimer > 0;
  }

  isComboArmed() {
    return this.comboArmed;
  }

  /** Called by CombatSystem when a player hit consumes the armed combo. */
  consumeCombo() {
    if (!this.comboArmed) return false;
    this.comboArmed = false;
    this.comboArmTimer = 0;
    this.stats.comboLandedCount += 1;
    if (this.currentAction === 'TEAM_COMBO') {
      this.currentAction = null;
      this.actionTimer = 0;
    }
    return true;
  }

  /**
   * Returns the blocker reason for an action, or null when the action is legal
   * in the current state. These checks are physical/resource legality only.
   */
  legalityBlocker(action, { energy, doom, comboArmed }) {
    if (!doom || !doom.alive) return 'doom-defeated';
    if (action === 'INTERRUPT') {
      if (!doom.shieldActive) return 'shield-inactive';
      if (energy < AI_MIN_ENERGY.INTERRUPT) return 'energy';
      return null;
    }
    if (action === 'TEAM_COMBO') {
      if (doom.shieldActive) return 'shield-active';
      if (!(doom.vulnerabilityTimer > 0)) return 'no-vulnerability';
      if (comboArmed) return 'combo-already-armed';
      if (energy < AI_MIN_ENERGY.TEAM_COMBO) return 'energy';
      return null;
    }
    if (action === 'ATTACK') {
      if (energy < AI_MIN_ENERGY.ATTACK) return 'energy';
      return null;
    }
    if (action === 'DEFEND') {
      if (energy < AI_MIN_ENERGY.DEFEND) return 'energy';
      return null;
    }
    if (action === 'EVADE') {
      if (energy < AI_MIN_ENERGY.EVADE) return 'energy';
      return null;
    }
    return 'unknown-action';
  }

  syncCompanion(companion) {
    if (!companion) return;
    companion.energy = this.energy;
    companion.ready = this.cooldown <= 0;
  }

  startAction(action, duration, companion) {
    this.currentAction = action;
    this.actionTimer = duration;
    companion?.setAction?.(action, duration);
  }

  update(dt, context = {}) {
    if (this.destroyed) return null;
    const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
    const ctx = context ?? {};

    this.cooldown = Math.max(0, this.cooldown - step);
    this.energy = clamp01(this.energy + AI_ENERGY_REGEN_PER_SECOND * step);

    this.defendTimer = Math.max(0, this.defendTimer - step);
    this.evadeTimer = Math.max(0, this.evadeTimer - step);

    if (this.actionTimer > 0) {
      this.actionTimer = Math.max(0, this.actionTimer - step);
      if (this.actionTimer === 0 && this.currentAction !== 'TEAM_COMBO') {
        this.currentAction = null;
      }
    }

    if (this.comboArmed) {
      this.comboArmTimer = Math.max(0, this.comboArmTimer - step);
      if (this.comboArmTimer === 0) {
        this.comboArmed = false;
        if (this.currentAction === 'TEAM_COMBO') this.currentAction = null;
        this.emit('ai:combo-expired', {});
      }
    }

    const { player, doom, companion = null } = ctx;
    this.syncCompanion(companion);

    if (!player || !player.alive || !doom || !doom.alive) {
      this.currentAction = null;
      this.actionTimer = 0;
      this.syncCompanion(companion);
      return null;
    }

    if (this.cooldown > 0) {
      this.syncCompanion(companion);
      return null;
    }

    const features = extractDoomFeatures({
      player,
      companion,
      doom,
      projectiles: ctx.projectiles ?? [],
      timeRemaining: ctx.timeRemaining,
      matchDuration: ctx.matchDuration,
    });
    const probabilities = this.model.predictProbabilities(features);
    const topIndex = probabilities.reduce(
      (best, probability, index) => (probability > probabilities[best] ? index : best),
      0,
    );
    const topAction = this.actionNames[topIndex];

    const state = { energy: this.energy, doom, comboArmed: this.comboArmed };
    const blockers = this.actionNames.map((action) => this.legalityBlocker(action, state));
    const topBlocker = blockers[topIndex];

    this.stats.decisions += 1;

    if (topBlocker !== null) {
      this.stats.invalid += 1;
      let fallbackIndex = -1;
      for (let i = 0; i < this.actionNames.length; i += 1) {
        if (blockers[i] !== null) continue;
        if (fallbackIndex === -1 || probabilities[i] > probabilities[fallbackIndex]) fallbackIndex = i;
      }

      if (fallbackIndex === -1) {
        const decision = {
          action: topAction,
          predictedAction: topAction,
          valid: false,
          reason: topBlocker,
          confidence: probabilities[topIndex],
          predictedConfidence: probabilities[topIndex],
          probabilities: [...probabilities],
          features: [...features],
        };
        this.lastDecision = decision;
        this.cooldown = AI_RETRY_DELAY_SECONDS;
        this.syncCompanion(companion);
        this.onDecision?.(decision);
        return decision;
      }

      const fallbackAction = this.actionNames[fallbackIndex];
      const decision = {
        action: fallbackAction,
        predictedAction: topAction,
        valid: true,
        reason: `fallback-${topBlocker}`,
        confidence: probabilities[fallbackIndex],
        predictedConfidence: probabilities[topIndex],
        probabilities: [...probabilities],
        features: [...features],
      };
      this.lastDecision = decision;
      this.executeAction(fallbackAction, decision, ctx);
      this.syncCompanion(companion);
      this.onDecision?.(decision);
      return decision;
    }

    const decision = {
      action: topAction,
      predictedAction: topAction,
      valid: true,
      reason: 'model',
      confidence: probabilities[topIndex],
      predictedConfidence: probabilities[topIndex],
      probabilities: [...probabilities],
      features: [...features],
    };
    this.lastDecision = decision;
    this.executeAction(topAction, decision, ctx);
    this.syncCompanion(companion);
    this.onDecision?.(decision);
    return decision;
  }

  executeAction(action, decision, ctx) {
    const { doom, companion = null } = ctx;
    const cost = AI_ACTION_COST[action] ?? 0;
    this.energy = clamp01(this.energy - cost);
    this.cooldown = AI_ACTION_COOLDOWN[action] ?? 0.8;
    this.stats.actions += 1;

    switch (action) {
      case 'ATTACK': {
        const charging = doom.state === 'windup' && doom.isChargingAttack();
        const suppressed = charging && typeof doom.suppressAttack === 'function'
          ? Boolean(doom.suppressAttack())
          : false;
        this.stats.attackCount += 1;
        this.startAction('ATTACK', ACTION_TIMER_BY_ACTION.ATTACK, companion);
        this.emit('ai:attack', { suppressed, enemy: doom, decision });
        return;
      }
      case 'DEFEND': {
        this.defendTimer = DEFEND_DURATION;
        this.stats.defendCount += 1;
        this.startAction('DEFEND', ACTION_TIMER_BY_ACTION.DEFEND, companion);
        this.emit('ai:defend', { enemy: doom, decision });
        return;
      }
      case 'INTERRUPT': {
        const broken = doom.breakShield('ai');
        if (!broken) {
          // The shield state changed underneath the decision; keep resources
          // and retry shortly rather than claiming a false interrupt.
          this.energy = clamp01(this.energy + cost);
          this.cooldown = AI_RETRY_DELAY_SECONDS;
          this.stats.actions -= 1;
          decision.valid = false;
          decision.reason = doom.shieldActive ? 'interrupt-failed' : 'shield-inactive';
          return;
        }
        this.stats.interruptCount += 1;
        this.startAction('INTERRUPT', ACTION_TIMER_BY_ACTION.INTERRUPT, companion);
        this.emit('ai:interrupt', { enemy: doom, decision });
        return;
      }
      case 'EVADE': {
        this.evadeTimer = EVADE_DURATION;
        this.stats.evadeCount += 1;
        this.startAction('EVADE', ACTION_TIMER_BY_ACTION.EVADE, companion);
        this.emit('ai:evade', { enemy: doom, decision });
        return;
      }
      case 'TEAM_COMBO': {
        this.comboArmed = true;
        this.comboArmTimer = COMBO_WINDOW_DURATION;
        this.stats.comboPrimedCount += 1;
        this.startAction('TEAM_COMBO', ACTION_TIMER_BY_ACTION.TEAM_COMBO, companion);
        this.emit('ai:combo-armed', { enemy: doom, decision });
        return;
      }
      default:
        return;
    }
  }

  destroy() {
    this.destroyed = true;
    this.currentAction = null;
    this.actionTimer = 0;
    this.defendTimer = 0;
    this.evadeTimer = 0;
    this.comboArmed = false;
    this.comboArmTimer = 0;
  }
}
