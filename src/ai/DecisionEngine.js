/**
 * DecisionEngine.js
 * 
 * Maps the NeuralNetwork's output probabilities to concrete AI decisions
 * for the Doctor Doom companion (A.R.C.). Handles validation, cooldowns,
 * and ensures decisions are sensible given the current battlefield state.
 * 
 * Decision validity rules:
 * - INTERRUPT only valid when Doom has vulnerability window AND AI has sufficient energy
 * - EVADE only valid when player is under severe threat
 * - DEFEND only valid when player is low on health or Doom is attacking
 * - ATTACK default when safe and no other action is strongly justified
 * - TEAM_COMBO only when both specials are charged and positioning is good
 */

export class DecisionEngine {
  /**
   * Create a DecisionEngine.
   * 
   * @param {NeuralNetwork} nn - The trained neural network instance
   * @param {Object} options - Configuration options
   * @param {number} options.minDecisionIntervalMs - Minimum milliseconds between decisions (default: 300)
   * @param {number} options.energyThreshold - Minimum energy to consider ATTACK/TEAM_COMBO (default: 0.3)
   */
  constructor(nn, options = {}) {
    this.nn = nn;
    this.minDecisionIntervalMs = options.minDecisionIntervalMs || 300;
    this.energyThreshold = options.energyThreshold || 0.3;

    // Decision tracking
    this.lastDecisionTime = 0;
    this.lastAction = null;
    this.decisionCounter = 0;
  }

  /**
   * Determine the best action given the current game state.
   * 
   * @param {Object} state - Current game state from window.__AVENGERS_RUSH__.getState()
   * @returns {Object} - Decision result with action, confidence, and validity info
   */
  decide(state) {
    const now = performance.now();

    // Throttle: enforce minimum interval between decisions
    if (now - this.lastDecisionTime < this.minDecisionIntervalMs) {
      return {
        action: this.lastAction,
        confidence: 0,
        throttled: true,
        reason: 'decisionInterval'
      };
    }

    // Extract 12 features from game state
    const features = new FeatureExtractor().extract(state);

    // Run neural network prediction
    const prediction = this.nn.predict(features);

    // Validate and potentially modify the prediction
    const validated = this.validatePrediction(prediction, features, state);

    // Update tracking
    this.lastDecisionTime = now;
    this.lastAction = validated.action;

    // Increment decision counter
    this.decisionCounter++;

    return {
      action: validated.action,
      predictedAction: prediction.predictedAction,
      confidence: validated.confidence,
      probabilities: prediction.probabilities,
      logits: prediction.logits,
      throttled: false,
      reason: 'success'
    };
  }

  /**
   * Validate and potentially override the raw neural network prediction.
   * 
   * Validity rules ensure the companion behaves sensibly:
   * - INTERRUPT requires vulnerability window + sufficient energy
   * - EVADE requires player under threat + AI special ready
   * - DEFEND requires low player health or Doom attacking
   * - TEAM_COMBO requires both specials charged + good positioning
   * - ATTACK is the default safe action
   * 
   * @param {Object} prediction - Raw NeuralNetwork.predict() result
   * @param {Float32Array} features - Normalized 12 features
   * @param {Object} state - Current game state
   * @returns {Object} - Validated decision with action, confidence, and reason
   */
  validatePrediction(prediction, features, state) {
    const action = prediction.predictedAction;
    const probabilities = prediction.probabilities;
    const probMap = {
      ATTACK: probabilities[0],
      DEFEND: probabilities[1],
      INTERRUPT: probabilities[2],
      EVADE: probabilities[3],
      TEAM_COMBO: probabilities[4],
    };

    // Rule 1: INTERRUPT validity — must have Doom vulnerability window
    // and AI must have sufficient energy
    const interruptEnergy = features[9] // ai_energy
      && features[9] > 0.2 ? 1.0 : 0.0;

    const interruptValid = (
      action === 'INTERRUPT' &&
      features[11] > 0.5 && // doom_vulnerability_state > 0.5
      interruptEnergy > 0.5
    );

    // Rule 2: EVADE validity — player must be under threat
    // and AI must have special ability ready
    const evadeValid = (
      action === 'EVADE' &&
      features[6] > 0.5 && // player_under_threat
      features[7] > 0.5    // ai_special_ready
    );

    // Rule 3: DEFEND validity — player low health OR Doom attacking
    const defendValid = (
      action === 'DEFEND' &&
      (features[0] < 0.4 || // player_health_pct < 0.4
        features[5] > 0.6)   // doom_attack_warning > 0.6
    );

    // Rule 4: TEAM_COMBO validity — both specials charged + good positioning
    const comboValid = (
      action === 'TEAM_COMBO' &&
      features[7] > 0.7 &&   // ai_special_ready > 0.7
      features[8] > 0.7 &&   // player_special_ready > 0.7
      features[3] < 0.5 &&   // ai_to_doom_dist < 0.5
      features[4] < 0.5 &&   // player_to_doom_dist < 0.5
      features[9] > 0.5 &&   // ai_energy > 0.5
      features[10] > 0.5     // player_energy > 0.5
    );

    // Rule 5: ATTACK validity — safe when no other urgent action applies
    // Attack is valid when Doom is not warning and we have energy
    const attackValid = (
      action === 'ATTACK' &&
      features[5] < 0.3 &&   // doom_attack_warning < 0.3
      features[9] > 0.3 &&   // ai_energy > 0.3
      features[10] > 0.3     // player_energy > 0.3
    );

    // Apply priority-ordered validity checks
    // Priority: INTERRUPT > EVADE > TEAM_COMBO > DEFEND > ATTACK
    if (interruptValid) {
      return {
        action: 'INTERRUPT',
        confidence: probMap.INTERRUPT,
        reason: 'interruptWindow',
        probabilities: probMap,
        rawPrediction: action,
      };
    }

    if (evadeValid) {
      return {
        action: 'EVADE',
        confidence: probMap.EVADE,
        reason: 'playerThreat',
        probabilities: probMap,
        rawPrediction: action,
      };
    }

    if (comboValid) {
      return {
        action: 'TEAM_COMBO',
        confidence: probMap.TEAM_COMBO,
        reason: 'comboOpportunity',
        probabilities: probMap,
        rawPrediction: action,
      };
    }

    if (defendValid) {
      return {
        action: 'DEFEND',
        confidence: probMap.DEFEND,
        reason: 'lowHealthOrAttack',
        probabilities: probMap,
        rawPrediction: action,
      };
    }

    if (attackValid) {
      return {
        action: 'ATTACK',
        confidence: probMap.ATTACK,
        reason: 'safeToAttack',
        probabilities: probMap,
        rawPrediction: action,
      };
    }

    // Fallback: return the raw NN prediction but label it as uncertain
    // This ensures the game never gets stuck with no valid action
    return {
      action: action,
      confidence: probabilities[prediction.predictedIndex] || 0.2,
      reason: 'fallbackNN',
      probabilities: probMap,
      rawPrediction: action,
    };
  }
}