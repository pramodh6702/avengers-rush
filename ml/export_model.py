"""Export the trained MLP, its normalization parameters and reference cases.

Outputs:
    public/models/mlp_model.json          Browser-ready model (local inference only)
    tests/fixtures/model_reference.json   Python reference predictions for JS parity tests

Usage:
    python ml/export_model.py
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = ROOT.parent
DATASET_DIR = ROOT / "dataset"
BUNDLE_PATH = DATASET_DIR / "model_bundle.joblib"
DATASET_PATH = DATASET_DIR / "training_data.csv"
METRICS_PATH = DATASET_DIR / "metrics.json"
MODEL_OUT = PROJECT_ROOT / "public" / "models" / "mlp_model.json"
REFERENCE_OUT = PROJECT_ROOT / "tests" / "fixtures" / "model_reference.json"

REFERENCE_CASES = 24


def round_floats(values: np.ndarray, digits: int = 12) -> list:
    return np.round(values.astype(float), digits).tolist()


def main() -> None:
    if not BUNDLE_PATH.exists():
        raise SystemExit("Model bundle not found. Run: python ml/train_model.py")
    if not DATASET_PATH.exists():
        raise SystemExit("Dataset not found. Run: python ml/generate_dataset.py")

    bundle = joblib.load(BUNDLE_PATH)
    model = bundle["model"]
    scaler = bundle["scaler"]
    feature_names: list[str] = bundle["featureNames"]
    action_names: list[str] = bundle["actionNames"]
    architecture: list[int] = bundle["architecture"]

    coefs = [np.asarray(coef, dtype=np.float64) for coef in model.coefs_]
    intercepts = [np.asarray(bias, dtype=np.float64) for bias in model.intercepts_]
    expected_inputs = architecture[:-1]
    expected_outputs = architecture[1:]
    for index, (coef, bias) in enumerate(zip(coefs, intercepts)):
        expected_shape = (expected_inputs[index], expected_outputs[index])
        if coef.shape != expected_shape or bias.shape != (expected_outputs[index],):
            raise SystemExit(f"Layer {index} has invalid shape: {coef.shape}, {bias.shape}")

    if model.activation != "relu" or model.out_activation_ != "softmax":
        raise SystemExit("Model must use ReLU hidden layers and softmax output")

    layers = [
        {
            "weights": round_floats(coef),
            "biases": round_floats(bias),
        }
        for coef, bias in zip(coefs, intercepts)
    ]

    metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8")) if METRICS_PATH.exists() else bundle.get("metrics", {})
    model_document = {
        "format": "avengers-rush-mlp",
        "version": 1,
        "runtime": "local-javascript",
        "architecture": architecture,
        "hiddenActivation": "relu",
        "outputActivation": "softmax",
        "featureNames": feature_names,
        "actionNames": action_names,
        "normalization": {
            "type": "standard",
            "mean": round_floats(np.asarray(scaler.mean_, dtype=np.float64)),
            "scale": round_floats(np.asarray(scaler.scale_, dtype=np.float64)),
        },
        "layers": layers,
        "training": {
            "samples": metrics.get("samplesTotal"),
            "trainAccuracy": metrics.get("trainAccuracy"),
            "testAccuracy": metrics.get("testAccuracy"),
            "testLogLoss": metrics.get("testLogLoss"),
            "epochs": metrics.get("epochsRun"),
            "randomState": metrics.get("randomState"),
        },
    }

    MODEL_OUT.parent.mkdir(parents=True, exist_ok=True)
    model_text = json.dumps(model_document, indent=2) + "\n"
    MODEL_OUT.write_text(model_text, encoding="utf-8")
    model_hash = hashlib.sha256(model_text.encode("utf-8")).hexdigest()

    # Build reference cases from real dataset rows. Ensure every action class is
    # represented, then fill the remainder deterministically.
    frame = pd.read_csv(DATASET_PATH)
    features_all = frame[feature_names].to_numpy(dtype=np.float64)
    labels_all = frame["action"].to_numpy(dtype=int)
    scaled_all = scaler.transform(features_all)
    probabilities_all = model.predict_proba(scaled_all)
    predicted_all = probabilities_all.argmax(axis=1)

    chosen: list[int] = []
    for action_index in range(len(action_names)):
        candidates = np.where((labels_all == action_index) & (predicted_all == action_index))[0]
        if len(candidates) > 0:
            chosen.append(int(candidates[0]))
    cursor = 0
    while len(chosen) < REFERENCE_CASES and cursor < len(frame):
        if cursor not in chosen:
            chosen.append(cursor)
        cursor += 1

    cases = []
    for row_index in chosen[:REFERENCE_CASES]:
        raw = features_all[row_index]
        scaled = scaler.transform(raw.reshape(1, -1))[0]
        hidden_1 = np.maximum(scaled @ coefs[0] + intercepts[0], 0.0)
        hidden_2 = np.maximum(hidden_1 @ coefs[1] + intercepts[1], 0.0)
        logits = hidden_2 @ coefs[2] + intercepts[2]
        expected = probabilities_all[row_index]
        cases.append(
            {
                "row": int(row_index),
                "features": [float(value) for value in raw],
                "normalized": [float(value) for value in scaled],
                "hidden1": [float(value) for value in hidden_1],
                "hidden2": [float(value) for value in hidden_2],
                "logits": [float(value) for value in logits],
                "probabilities": [float(value) for value in expected],
                "predicted": int(predicted_all[row_index]),
                "expectedAction": action_names[int(predicted_all[row_index])],
            }
        )

    reference = {
        "modelSha256": model_hash,
        "tolerance": 1e-6,
        "featureNames": feature_names,
        "actionNames": action_names,
        "cases": cases,
    }
    REFERENCE_OUT.parent.mkdir(parents=True, exist_ok=True)
    REFERENCE_OUT.write_text(json.dumps(reference, indent=2) + "\n", encoding="utf-8")

    print(f"Exported browser model: {MODEL_OUT}")
    print(f"Architecture: {architecture}")
    print(f"Model SHA-256: {model_hash}")
    print(f"Reference cases: {len(cases)} -> {REFERENCE_OUT}")


if __name__ == "__main__":
    main()
