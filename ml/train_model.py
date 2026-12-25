"""Train the 12 -> 24 -> 12 -> 5 Doom companion MLP with scikit-learn.

Usage:
    python ml/train_model.py
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, log_loss
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
DATASET_DIR = ROOT / "dataset"
DATASET_PATH = DATASET_DIR / "training_data.csv"
METADATA_PATH = DATASET_DIR / "dataset_metadata.json"
BUNDLE_PATH = DATASET_DIR / "model_bundle.joblib"
METRICS_PATH = DATASET_DIR / "metrics.json"

RANDOM_STATE = 42
HIDDEN_LAYERS = (24, 12)
MINIMUM_TEST_ACCURACY = 0.92


def main() -> None:
    if not DATASET_PATH.exists():
        raise SystemExit("Dataset not found. Run: python ml/generate_dataset.py")

    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    feature_names: list[str] = metadata["featureNames"]
    action_names: list[str] = metadata["actionNames"]
    frame = pd.read_csv(DATASET_PATH)

    missing = [name for name in [*feature_names, "action"] if name not in frame.columns]
    if missing:
        raise SystemExit(f"Dataset is missing columns: {missing}")

    x = frame[feature_names].to_numpy(dtype=np.float64)
    y = frame["action"].to_numpy(dtype=int)
    if not np.isfinite(x).all():
        raise SystemExit("Dataset contains NaN or infinite feature values")
    if y.min() < 0 or y.max() >= len(action_names):
        raise SystemExit("Dataset contains unknown action labels")

    x_train, x_test, y_train, y_test = train_test_split(
        x,
        y,
        test_size=0.2,
        random_state=RANDOM_STATE,
        stratify=y,
    )

    scaler = StandardScaler()
    x_train_scaled = scaler.fit_transform(x_train)
    x_test_scaled = scaler.transform(x_test)

    model = MLPClassifier(
        hidden_layer_sizes=HIDDEN_LAYERS,
        activation="relu",
        solver="adam",
        alpha=1e-4,
        batch_size=64,
        learning_rate_init=0.003,
        max_iter=1500,
        early_stopping=True,
        validation_fraction=0.12,
        n_iter_no_change=35,
        random_state=RANDOM_STATE,
    )
    model.fit(x_train_scaled, y_train)

    if model.out_activation_ != "softmax":
        raise SystemExit(f"Expected softmax output, got {model.out_activation_}")

    expected_shapes = [(len(feature_names), 24), (24, 12), (12, len(action_names))]
    actual_shapes = [tuple(coef.shape) for coef in model.coefs_]
    if actual_shapes != expected_shapes:
        raise SystemExit(f"Unexpected layer shapes: {actual_shapes}")

    train_predictions = model.predict(x_train_scaled)
    test_predictions = model.predict(x_test_scaled)
    test_probabilities = model.predict_proba(x_test_scaled)

    train_accuracy = float(accuracy_score(y_train, train_predictions))
    test_accuracy = float(accuracy_score(y_test, test_predictions))
    labels_present = sorted(set(y_test.tolist()) | set(test_predictions.tolist()))
    test_log_loss = float(log_loss(y_test, test_probabilities, labels=list(range(len(action_names)))))
    report = classification_report(
        y_test,
        test_predictions,
        labels=list(range(len(action_names))),
        target_names=action_names,
        output_dict=True,
        zero_division=0,
    )
    matrix = confusion_matrix(y_test, test_predictions, labels=list(range(len(action_names))))

    metrics = {
        "model": "MLPClassifier",
        "architecture": [len(feature_names), 24, 12, len(action_names)],
        "hiddenActivation": "relu",
        "outputActivation": model.out_activation_,
        "solver": model.solver,
        "randomState": RANDOM_STATE,
        "epochsRun": int(model.n_iter_),
        "samplesTotal": int(len(y)),
        "samplesTrain": int(len(y_train)),
        "samplesTest": int(len(y_test)),
        "trainAccuracy": train_accuracy,
        "testAccuracy": test_accuracy,
        "testLogLoss": test_log_loss,
        "perClass": {
            name: {
                "precision": float(report[name]["precision"]),
                "recall": float(report[name]["recall"]),
                "f1": float(report[name]["f1-score"]),
                "support": int(report[name]["support"]),
            }
            for name in action_names
        },
        "confusionMatrix": matrix.tolist(),
        "labels": action_names,
        "datasetSeed": metadata.get("seed"),
        "labelsPresentInEvaluation": labels_present,
    }

    bundle = {
        "model": model,
        "scaler": scaler,
        "featureNames": feature_names,
        "actionNames": action_names,
        "architecture": metrics["architecture"],
        "metrics": metrics,
        "datasetMetadata": metadata,
        "randomState": RANDOM_STATE,
    }
    joblib.dump(bundle, BUNDLE_PATH)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")

    print(f"Trained MLP in {model.n_iter_} epochs")
    print(f"Train accuracy: {train_accuracy:.4f}")
    print(f"Test accuracy:  {test_accuracy:.4f}")
    print(f"Test log loss:  {test_log_loss:.4f}")
    print("Confusion matrix (rows=true, cols=predicted):")
    print(matrix)
    print(f"Saved bundle: {BUNDLE_PATH}")

    if test_accuracy < MINIMUM_TEST_ACCURACY:
        raise SystemExit(
            f"Test accuracy {test_accuracy:.3f} is below required {MINIMUM_TEST_ACCURACY:.2f}"
        )


if __name__ == "__main__":
    main()
