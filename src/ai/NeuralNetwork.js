/**
 * NeuralNetwork.js
 * 
 * A minimal Multi-Layer Perceptron implementation that mirrors the
 * Python MLPClassifier architecture: 12 → 24 → 12 → 5 with ReLU/softmax.
 * 
 * Architecture:
 *   Input:   12 features
 *   Hidden 1: 24 neurons, ReLU activation
 *   Hidden 2: 12 neurons, ReLU activation
 *   Output:  5 neurons, softmax activation
 *   Actions: ATTACK, DEFEND, INTERRUPT, EVADE, TEAM_COMBO
 * 
 * This class does NOT use external libraries — pure ES6 JavaScript
 * with Float32Array math for browser-based local inference.
 * 
 * Weight format note: The model JSON stores weights in transposed form:
 *   weights[k][j] = connection from input/kth-neuron to jth-output-neuron
 *   (rather than the more common [output][input] convention).
 *   This means the forward pass computes:
 *     output[j] = bias[j] + sum(input[k] * weight[k][j])
 */

export class NeuralNetwork {
  /**
   * Construct a NeuralNetwork from a model JSON object.
   * 
   * @param {Object} model - Model JSON from ai-model.json
   * @param {Object} model.architecture - [12, 24, 12, 5]
   * @param {Object[]} model.layers - Weight/bias pairs for each layer
   * @param {number[][]} model.layers[].weights - Layer weights, stored as [inputCnt][outputCnt]
   * @param {number[]} model.layers[].biases - Bias vector [outputCnt]
   * @param {string} model.featureNames - 12 feature names
   * @param {string[]} model.actionNames - ['ATTACK', 'DEFEND', 'INTERRUPT', 'EVADE', 'TEAM_COMBO']
   * @param {Object} model.normalization - StandardScaler mean/std dev
   */
  constructor(model) {
    if (!model || !model.layers) {
      throw new Error('Invalid model: missing layers array');
    }

    this.architecture = model.architecture; // [12, 24, 12, 5]
    this.featureNames = model.featureNames;
    this.actionNames = model.actionNames;
    this.normalization = model.normalization;
    this.hiddenActivation = model.hiddenActivation || 'relu';
    this.outputActivation = model.outputActivation || 'softmax';

    // Unpack layers: the JSON stores weights transposed as [input][output].
    // We'll keep them in that format for the forward pass to avoid an extra transpose step.
    this.weights = []; // weight matrices kept in JSON format: [inputCnt][outputCnt]
    this.biases = [];  // bias vectors: [outputCnt]

    for (let i = 0; i < model.layers.length; i++) {
      const layer = model.layers[i];
      // In the JSON, weights are stored as a list of inputCnt lists,
      // each containing outputCnt values (transposed from sklearn's [output][input]).
      // We just store the raw list reference for the forward pass.
      this.weights.push(layer.weights);
      this.biases.push(layer.biases);
    }

    // Cache normalization parameters for inference
    this.mean = new Float32Array(this.normalization.mean);
    this.scale = new Float32Array(this.normalization.scale);
  }

  /**
   * Normalize input features using the saved StandardScaler parameters.
   * 
   * @param {number[]|Float32Array} rawInputs - 12 raw feature values
   * @returns {Float32Array} - 12 normalized features
   */
  normalize(rawInputs) {
    if (rawInputs.length !== 12) {
      throw new Error(`Expected 12 input features, got ${rawInputs.length}`);
    }

    const normalized = new Float32Array(12);
    for (let i = 0; i < 12; i++) {
      // StandardScaler: (value - mean) / scale
      const value = rawInputs[i];
      normalized[i] = (value - this.mean[i]) / (this.scale[i] !== 0 ? this.scale[i] : 1);
    }
    return normalized;
  }

  /**
   * Perform forward pass through the MLP.
   * 
   * For each layer, the computation uses the transposed weight format:
 *   output[j] = bias[j] + sum(input[k] * weight[k][j])
 * 
 * @param {Float32Array|number[]} inputs - 12 normalized battlefield features
 * @returns {Object} - Prediction result with probabilities and predicted action
 */
  predict(inputs) {
    // Ensure inputs are Float32Array and normalized
    let normalized;
    if (inputs instanceof Float32Array && inputs.length === 12) {
      normalized = inputs;
    } else {
      normalized = this.normalize(inputs);
    }

    // --- Hidden Layer 1: 12 → 24 with ReLU ---
    // JSON weights shape: 12 input × 24 output (stored as 12 lists of 24)
    // output[j] = bias[j] + sum(input[k] * weight[k][j])
    const hidden1 = new Float32Array(24);
    for (let j = 0; j < 24; j++) {
      let sum = this.biases[0][j];
      for (let k = 0; k < 12; k++) {
        sum += normalized[k] * this.weights[0][k][j];
      }
      // ReLU: max(0, x)
      hidden1[j] = sum > 0 ? sum : 0;
    }

    // --- Hidden Layer 2: 24 → 12 with ReLU ---
    // JSON weights shape: 24 input × 12 output (stored as 24 lists of 12)
    // output[j] = bias[j] + sum(hidden1[k] * weight[k][j])
    const hidden2 = new Float32Array(12);
    for (let j = 0; j < 12; j++) {
      let sum = this.biases[1][j];
      for (let k = 0; k < 24; k++) {
        sum += hidden1[k] * this.weights[1][k][j];
      }
      // ReLU: max(0, x)
      hidden2[j] = sum > 0 ? sum : 0;
    }

    // --- Output Layer: 12 → 5 with softmax ---
    // JSON weights shape: 12 input × 5 output (stored as 12 lists of 5)
    // output[j] = bias[j] + sum(hidden2[k] * weight[k][j])
    const logits = new Float32Array(5);
    for (let j = 0; j < 5; j++) {
      let sum = this.biases[2][j];
      for (let k = 0; k < 12; k++) {
        sum += hidden2[k] * this.weights[2][k][j];
      }
      logits[j] = sum;
    }

    // Softmax: exp(x) / sum(exp(x))
    // For numerical stability, subtract max first
    const expLogits = new Float32Array(5);
    let sumExp = 0;
    const maxLogit = Math.max(...logits);
    for (let i = 0; i < 5; i++) {
      expLogits[i] = Math.exp(logits[i] - maxLogit);
      sumExp += expLogits[i];
    }
    for (let i = 0; i < 5; i++) {
      expLogits[i] /= sumExp;
    }

    // Find predicted action (highest probability)
    let bestIdx = 0;
    let bestProb = expLogits[0];
    for (let i = 1; i < 5; i++) {
      if (expLogits[i] > bestProb) {
        bestProb = expLogits[i];
        bestIdx = i;
      }
    }

    return {
      probabilities: expLogits,        // Float32Array[5] — ATTACK, DEFEND, INTERRUPT, EVADE, TEAM_COMBO
      logits: logits,                  // Float32Array[5] — pre-softmax scores
      predictedIndex: bestIdx,         // 0-4
      predictedAction: this.actionNames[bestIdx], // String label
      confidence: expLogits[bestIdx],  // Float32
    };
  }
}