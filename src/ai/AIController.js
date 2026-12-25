/**
 * AIController.js
 * 
 * The main AI controller for the A.R.C. (Avengers Recon Companion) companion.
 * 
 * Events emitted (via game.events or custom event system):
 *   - 'ai:decision' — fired each time a decision is made
 *     detail: { action, confidence, reason, probabilities }
 *   - 'ai:model_loaded' — fired when model is successfully set up
 *   - 'ai:error' — fired if model setup fails
 */

import { FeatureExtractor } from './FeatureExtractor.js';
import { NeuralNetwork } from './NeuralNetwork.js';
import { DecisionEngine } from './DecisionEngine.js';

export class AIController {
  /**
   * Create an AIController instance.
   * 
   * @param {Object} options - Configuration options
   * @param {Object} options.model - Pre-trained ML model object from ai-model.json
   * @param {Object} options.events - EventEmitter for game events
   * @param {Function} options.onDecision - Callback fired when AI makes a decision
   * @param {number} [options.decisionIntervalMs=300] - Min ms between decisions
   * @param {number} [options.energyThreshold=0.3] - Min energy for aggressive actions
   */
  constructor(options = {}) {
    this.model = options.model || null;
    this.events = options.events || null;
    this.onDecision = options.onDecision || (() => {});
    this.decisionIntervalMs = options.decisionIntervalMs || 300;
    this.energyThreshold = options.energyThreshold || 0.3;

    this.neuralNetwork = null;
    this.decisionEngine = null;
    this.featureExtractor = null;
    this.isInitialized = false;
    this.lastDecisionTime = 0;
    this.lastAction = null;
    this.decisionCounter = 0;
  }

  /**
   * Set up the internal neural network and decision engine from the provided model.
   * Called by Game.js after the model is available.
   * 
   * @returns {Promise<void>}
   */
  async setup() {
    if (!this.model) {
      throw new Error('AIController: no model provided');
    }

    this.neuralNetwork = new NeuralNetwork(this.model);

    this.decisionEngine = new DecisionEngine(this.neuralNetwork, {
      energyThreshold: this.energyThreshold,
    });

    this.featureExtractor = new FeatureExtractor();

    this.isInitialized = true;

    this.onModelLoaded?.({
      architecture: this.neuralNetwork.architecture,
      featureCount: this.neuralNetwork.featureNames.length,
      actionCount: this.neuralNetwork.actionNames.length,
    });

    console.log('[AIController] Model setup complete — Doctor Doom companion ready');
  }

  /**
   * Called by the game loop each frame during the Doctor Doom encounter.
   * Runs AI decision logic with throttling (minimum interval between decisions).
   * 
   * @param {number} dt - Delta time in seconds since last frame
   * @param {Object} ctx - Context object with game state properties:
   *   - player: Player object
   *   - companion: Companion object (may be null)
   *   - doom: DoctorDoom enemy object
   *   - projectiles: Array of projectile objects
   *   - timeRemaining: remaining match timer in seconds
   *   - matchDuration: total match duration in seconds
   *   - elapsed: elapsed match time in seconds
   *   - events: EventEmitter for posting game events
   * @returns {Object|null} - Decision result or null if no decision this frame
   */
  update(dt, ctx) {
    if (!this.isInitialized || !this.neuralNetwork || !this.decisionEngine || !this.featureExtractor) return null;

    // Throttle: enforce minimum interval between decisions
    const now = performance.now() / 1000; // seconds
    if (now - this.lastDecisionTime < this.decisionIntervalMs / 1000) {
      return { throttled: true, reason: 'interval', action: this.lastAction };
    }

    // Check if we're in a Doom encounter
    const doom = ctx?.doom;
    if (!doom) {
      // Not a Doom encounter — no companion AI (solo rule)
      this.lastDecisionTime = now;
      this.lastAction = 'IDLE';
      if (this.events) this.events.emit('ai:decision', {
        action: 'IDLE',
        confidence: 1,
        reason: 'soloEncounter',
        probabilities: { ATTACK: 0, DEFEND: 0, INTERRUPT: 0, EVADE: 0, TEAM_COMBO: 0 },
      });
      return { throttled: false, reason: 'soloEncounter', action: 'IDLE' };
    }

    // Extract 12 features from the live battlefield state
    const features = this.featureExtractor.extract(ctx);

    // Run neural network prediction through the decision engine
    const decisionResult = this.decisionEngine.decide(features, ctx);

    // Update tracking
    this.lastDecisionTime = now;
    this.lastAction = decisionResult.action;
    this.decisionCounter++;

    // Emit AI decision event for the game system to react to
    if (this.events) {
      this.events.emit('ai:decision', {
        action: decisionResult.action,
        confidence: decisionResult.confidence,
        reason: decisionResult.reason,
        probabilities: decisionResult.probabilities,
        throttled: decisionResult.throttled,
      });
    }

    // Call user-provided callback
    this.onDecision(decisionResult);

    return {
      action: decisionResult.action,
      confidence: decisionResult.confidence,
      reason: decisionResult.reason,
      probabilities: decisionResult.probabilities,
      throttled: decisionResult.throttled,
    };
  }

  /**
   * Destroy the AI controller.
   * Should be called when the game round ends.
   */
  destroy() {
    this.isInitialized = false;
    this.neuralNetwork = null;
    this.decisionEngine = null;
    this.featureExtractor = null;
    this.model = null;
    console.log('[AIController] Destroyed');
  }
}