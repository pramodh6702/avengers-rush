/**
 * ModelLoader.js
 * 
 * Loads and caches the trained MLP model from the JSON bundle.
 * Follows the model format defined in public/models/ai-model.json.
 * 
 * Usage:
 *   const loader = new ModelLoader();
 *   await loader.load();
 *   const nn = loader.neuralNetwork; // NeuralNetwork instance
 */

export class ModelLoader {
  constructor(modelPath = 'models/ai-model.json') {
    this.modelPath = modelPath;
    this.model = null;
    this.neuralNetwork = null;
  }

  /**
   * Asynchronously load the model JSON and construct the NeuralNetwork.
   */
  async load() {
    const response = fetch(this.modelPath);
    const text = await response.text();
    this.model = JSON.parse(text);
    this.neuralNetwork = new NeuralNetwork(this.model);
    return this.neuralNetwork;
  }

  /**
   * Get the loaded model metadata.
   */
  getModelInfo() {
    if (!this.model) return null;
    return {
      architecture: this.model.architecture,
      featureCount: this.model.featureNames.length,
      actionCount: this.model.actionNames.length,
      hiddenActivation: this.model.hiddenActivation,
      outputActivation: this.model.outputActivation,
    };
  }

  /**
   * Get the list of feature names expected by the model.
   */
  getFeatureNames() {
    if (!this.model) return [];
    return this.model.featureNames;
  }

  /**
   * Get the list of action names (output labels).
   */
  getActionNames() {
    if (!this.model) return [];
    return this.model.actionNames;
  }
}