import { FEATURE_NAMES, ACTIONS } from './features.js';

export const EXPECTED_ARCHITECTURE = Object.freeze([12, 24, 12, 5]);

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function assertNumberArray(value, expectedLength, path) {
  if (!Array.isArray(value) || value.length !== expectedLength) {
    throw new Error(`Invalid MLP model: ${path} must be an array of length ${expectedLength}`);
  }
  for (const entry of value) {
    if (!isFiniteNumber(entry)) {
      throw new Error(`Invalid MLP model: ${path} contains a non-finite value`);
    }
  }
}

function assertMatrix(value, rows, cols, path) {
  if (!Array.isArray(value) || value.length !== rows) {
    throw new Error(`Invalid MLP model: ${path} must have ${rows} rows`);
  }
  value.forEach((row, index) => assertNumberArray(row, cols, `${path}[${index}]`));
}

/**
 * Validate an untrusted JSON model document before using it. Only plain
 * numeric parameters are accepted; no code or expressions are evaluated.
 */
export function validateModelDocument(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error('Invalid MLP model: expected a JSON object');
  }
  if (document.format !== 'avengers-rush-mlp') {
    throw new Error('Invalid MLP model: unsupported format');
  }
  if (document.version !== 1) {
    throw new Error(`Invalid MLP model: unsupported version ${document.version}`);
  }
  if (document.hiddenActivation !== 'relu' || document.outputActivation !== 'softmax') {
    throw new Error('Invalid MLP model: expected ReLU hidden layers and softmax output');
  }
  if (!Array.isArray(document.architecture) || document.architecture.length !== 4) {
    throw new Error('Invalid MLP model: architecture must contain four layer sizes');
  }
  if (document.architecture.some((size, index) => size !== EXPECTED_ARCHITECTURE[index])) {
    throw new Error(
      `Invalid MLP model: expected architecture ${EXPECTED_ARCHITECTURE.join('-')}, got ${document.architecture.join('-')}`,
    );
  }
  if (!Array.isArray(document.featureNames) || document.featureNames.length !== 12) {
    throw new Error('Invalid MLP model: feature names are missing or incomplete');
  }
  document.featureNames.forEach((name, index) => {
    if (name !== FEATURE_NAMES[index]) {
      throw new Error(`Invalid MLP model: feature ${index} must be "${FEATURE_NAMES[index]}"`);
    }
  });
  if (!Array.isArray(document.actionNames) || document.actionNames.length !== 5) {
    throw new Error('Invalid MLP model: action names are missing or incomplete');
  }
  document.actionNames.forEach((name, index) => {
    if (name !== ACTIONS[index]) {
      throw new Error(`Invalid MLP model: action ${index} must be "${ACTIONS[index]}"`);
    }
  });

  const normalization = document.normalization;
  if (!normalization || normalization.type !== 'standard') {
    throw new Error('Invalid MLP model: standard normalization parameters are required');
  }
  assertNumberArray(normalization.mean, 12, 'normalization.mean');
  assertNumberArray(normalization.scale, 12, 'normalization.scale');
  normalization.scale.forEach((scale, index) => {
    if (scale <= 0) throw new Error(`Invalid MLP model: normalization.scale[${index}] must be positive`);
  });

  if (!Array.isArray(document.layers) || document.layers.length !== 3) {
    throw new Error('Invalid MLP model: expected three weight layers');
  }
  const [inputSize, hiddenA, hiddenB, outputSize] = document.architecture;
  assertMatrix(document.layers[0].weights, inputSize, hiddenA, 'layers[0].weights');
  assertNumberArray(document.layers[0].biases, hiddenA, 'layers[0].biases');
  assertMatrix(document.layers[1].weights, hiddenA, hiddenB, 'layers[1].weights');
  assertNumberArray(document.layers[1].biases, hiddenB, 'layers[1].biases');
  assertMatrix(document.layers[2].weights, hiddenB, outputSize, 'layers[2].weights');
  assertNumberArray(document.layers[2].biases, outputSize, 'layers[2].biases');

  return document;
}

function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((value) => Math.exp(value - max));
  const sum = exps.reduce((total, value) => total + value, 0);
  return exps.map((value) => value / sum);
}

/**
 * Pure JavaScript implementation of the exported scikit-learn MLPClassifier:
 * standard normalization -> 12 -> ReLU(24) -> ReLU(12) -> softmax(5).
 */
export class LocalMLP {
  constructor(document) {
    validateModelDocument(document);
    this.document = document;
    this.featureNames = [...document.featureNames];
    this.actionNames = [...document.actionNames];
    this.architecture = [...document.architecture];
    this.mean = [...document.normalization.mean];
    this.scale = [...document.normalization.scale];
    this.layers = document.layers.map((layer) => ({
      weights: layer.weights.map((row) => [...row]),
      biases: [...layer.biases],
    }));
    this.training = document.training ? { ...document.training } : {};
  }

  static fromJSON(document) {
    return new LocalMLP(document);
  }

  normalize(features) {
    if (!Array.isArray(features) || features.length !== this.mean.length) {
      throw new Error(`Expected ${this.mean.length} input features, received ${features?.length ?? 0}`);
    }
    return features.map((value, index) => {
      if (!isFiniteNumber(value)) throw new Error(`Feature ${this.featureNames[index]} is not a finite number`);
      return (value - this.mean[index]) / this.scale[index];
    });
  }

  /** Returns every intermediate activation and the raw output logits. */
  forwardDetailed(features) {
    const normalized = this.normalize(features);
    const layers = this.layers;
    const hidden1 = [];
    for (let j = 0; j < layers[0].biases.length; j += 1) {
      let sum = layers[0].biases[j];
      for (let i = 0; i < normalized.length; i += 1) {
        sum += normalized[i] * layers[0].weights[i][j];
      }
      hidden1.push(Math.max(0, sum));
    }
    const hidden2 = [];
    for (let j = 0; j < layers[1].biases.length; j += 1) {
      let sum = layers[1].biases[j];
      for (let i = 0; i < hidden1.length; i += 1) {
        sum += hidden1[i] * layers[1].weights[i][j];
      }
      hidden2.push(Math.max(0, sum));
    }
    const logits = [];
    for (let j = 0; j < layers[2].biases.length; j += 1) {
      let sum = layers[2].biases[j];
      for (let i = 0; i < hidden2.length; i += 1) {
        sum += hidden2[i] * layers[2].weights[i][j];
      }
      logits.push(sum);
    }
    return { normalized, hidden1, hidden2, logits, probabilities: softmax(logits) };
  }

  predictProbabilities(features) {
    return this.forwardDetailed(features).probabilities;
  }

  predict(features) {
    const probabilities = this.predictProbabilities(features);
    let index = 0;
    for (let i = 1; i < probabilities.length; i += 1) {
      if (probabilities[i] > probabilities[index]) index = i;
    }
    return {
      index,
      label: this.actionNames[index],
      confidence: probabilities[index],
      probabilities,
    };
  }
}

export async function loadModel(url = './models/mlp_model.json', fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation available to load the local model');
  }
  let response;
  try {
    response = await fetchImpl(url);
  } catch (error) {
    throw new Error(`Unable to fetch the local MLP model at ${url}: ${error.message}`);
  }
  if (!response.ok) {
    throw new Error(`Unable to load the local MLP model (${response.status} ${response.statusText})`);
  }
  let document;
  try {
    document = await response.json();
  } catch (error) {
    throw new Error(`The local MLP model is not valid JSON: ${error.message}`);
  }
  return LocalMLP.fromJSON(document);
}
