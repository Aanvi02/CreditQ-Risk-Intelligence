import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from xgboost import XGBClassifier
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    average_precision_score,
    precision_recall_curve,
    confusion_matrix,
    brier_score_loss,
    auc
)


ROOT = Path(__file__).resolve().parents[1]

DATA_PATH = ROOT / "credit_risk_dataset.csv"

MODEL_DIR = ROOT / "models" / "candidate"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(DATA_PATH)

original_records = len(df)

df = df.drop_duplicates().copy()

duplicates_removed = original_records - len(df)

df = df[
    df["person_age"].between(18, 100)
    & (df["person_income"] > 0)
    & (df["loan_amnt"] > 0)
    & (df["cb_person_cred_hist_length"] >= 0)
    & (
        df["cb_person_cred_hist_length"]
        <= df["person_age"]
    )
    & (
        df["person_emp_length"].isna()
        | (
            df["person_emp_length"].between(0, 60)
            & (
                df["person_emp_length"]
                <= df["person_age"]
            )
        )
    )
    & (
        df["loan_int_rate"].isna()
        | df["loan_int_rate"].between(0, 100)
    )
    & df["loan_status"].isin([0, 1])
].copy()

df["loan_percent_income"] = (
    df["loan_amnt"] / df["person_income"]
).round(2)

numeric_features = [
    "person_age",
    "person_income",
    "person_emp_length",
    "loan_amnt",
    "loan_int_rate",
    "loan_percent_income",
    "cb_person_cred_hist_length"
]

categorical_features = [
    "person_home_ownership",
    "loan_intent",
    "loan_grade",
    "cb_person_default_on_file"
]

features = numeric_features + categorical_features

df = df[features + ["loan_status"]].drop_duplicates()

df = df.drop_duplicates(
    subset=features,
    keep=False
)

X = df[features]

y = df["loan_status"].astype(int)

X_train, X_remaining, y_train, y_remaining = train_test_split(
    X,
    y,
    test_size=0.4,
    stratify=y,
    random_state=42
)

X_val, X_test, y_val, y_test = train_test_split(
    X_remaining,
    y_remaining,
    test_size=0.5,
    stratify=y_remaining,
    random_state=42
)

print("Original records:", original_records)
print("Duplicates removed:", duplicates_removed)
print("Cleaned records:", len(df))
print("Training records:", len(X_train))
print("Validation records:", len(X_val))
print("Test records:", len(X_test))


def create_preprocessor(scale=False):

    numeric_steps = [
        ("imputer", SimpleImputer(strategy="median"))
    ]

    if scale:
        numeric_steps.append(
            ("scaler", StandardScaler())
        )

    numeric_pipeline = Pipeline(numeric_steps)

    categorical_pipeline = Pipeline([
        (
            "imputer",
            SimpleImputer(strategy="most_frequent")
        ),
        (
            "encoder",
            OneHotEncoder(handle_unknown="ignore")
        )
    ])

    return ColumnTransformer(
        transformers=[
            (
                "num",
                numeric_pipeline,
                numeric_features
            ),
            (
                "cat",
                categorical_pipeline,
                categorical_features
            )
        ],
        sparse_threshold=0.0
    )


logistic_model = Pipeline([
    (
        "preprocessor",
        create_preprocessor(scale=True)
    ),
    (
        "classifier",
        LogisticRegression(
            class_weight="balanced",
            max_iter=1000,
            random_state=42
        )
    )
])

print("\nTraining Logistic Regression...")

logistic_model.fit(X_train, y_train)

negative_count = int((y_train == 0).sum())

positive_count = int((y_train == 1).sum())

class_weight = negative_count / positive_count

xgb_model = Pipeline([
    (
        "preprocessor",
        create_preprocessor()
    ),
    (
        "classifier",
        XGBClassifier(
            n_estimators=300,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            scale_pos_weight=class_weight,
            eval_metric="logloss",
            random_state=42,
            n_jobs=4
        )
    )
])

print("Training XGBoost...")

xgb_model.fit(X_train, y_train)


def find_best_threshold(y_true, probabilities):

    precision, recall, thresholds = precision_recall_curve(
        y_true,
        probabilities
    )

    f1_scores = (
        2 * precision[:-1] * recall[:-1]
        / (
            precision[:-1]
            + recall[:-1]
            + 1e-9
        )
    )

    index = np.argmax(f1_scores)

    return float(thresholds[index])


def evaluate_model(
    y_true,
    probabilities,
    threshold
):

    predictions = (
        probabilities >= threshold
    ).astype(int)

    precision_curve, recall_curve, _ = (
        precision_recall_curve(
            y_true,
            probabilities
        )
    )

    return {
        "accuracy": float(
            accuracy_score(y_true, predictions)
        ),
        "precision": float(
            precision_score(
                y_true,
                predictions,
                zero_division=0
            )
        ),
        "recall": float(
            recall_score(
                y_true,
                predictions,
                zero_division=0
            )
        ),
        "f1": float(
            f1_score(
                y_true,
                predictions,
                zero_division=0
            )
        ),
        "roc_auc": float(
            roc_auc_score(
                y_true,
                probabilities
            )
        ),
        "pr_auc": float(
            auc(recall_curve, precision_curve)
        ),
        "average_precision": float(
            average_precision_score(
                y_true,
                probabilities
            )
        ),
        "brier_score": float(
            brier_score_loss(
                y_true,
                probabilities
            )
        ),
        "confusion_matrix": confusion_matrix(
            y_true,
            predictions,
            labels=[0, 1]
        ).tolist(),
        "threshold": float(threshold)
    }


lr_val_prob = logistic_model.predict_proba(
    X_val
)[:, 1]

xgb_val_prob = xgb_model.predict_proba(
    X_val
)[:, 1]

lr_threshold = find_best_threshold(
    y_val,
    lr_val_prob
)

xgb_threshold = find_best_threshold(
    y_val,
    xgb_val_prob
)

lr_test_prob = logistic_model.predict_proba(
    X_test
)[:, 1]

xgb_test_prob = xgb_model.predict_proba(
    X_test
)[:, 1]

lr_results = evaluate_model(
    y_test,
    lr_test_prob,
    lr_threshold
)

xgb_results = evaluate_model(
    y_test,
    xgb_test_prob,
    xgb_threshold
)

default_results = evaluate_model(
    y_test,
    xgb_test_prob,
    0.5
)

report = {
    "model": "XGBoost",
    "calibrated": False,
    "original_records": int(original_records),
    "duplicates_removed": int(duplicates_removed),
    "cleaned_records": int(len(df)),
    "train_records": int(len(X_train)),
    "validation_records": int(len(X_val)),
    "test_records": int(len(X_test)),
    "threshold": xgb_threshold,
    "threshold_selection": (
        "Maximum F1 on validation set"
    ),
    "test_metrics": xgb_results,
    "baseline_test_metrics": lr_results,
    "default_threshold_metrics": default_results
}

joblib.dump(
    xgb_model.named_steps["preprocessor"],
    MODEL_DIR / "preprocessor.joblib"
)

xgb_model.named_steps["classifier"].save_model(
    str(MODEL_DIR / "creditq_xgboost.ubj")
)

with open(
    MODEL_DIR / "evaluation.json",
    "w",
    encoding="utf-8"
) as file:

    json.dump(
        report,
        file,
        indent=4
    )

print("\n========== MODEL COMPARISON ==========")

comparison = pd.DataFrame({
    "Logistic Regression": lr_results,
    "XGBoost": xgb_results
})

print(
    comparison.loc[
        [
            "accuracy",
            "precision",
            "recall",
            "f1",
            "roc_auc",
            "pr_auc",
            "threshold"
        ]
    ]
)

print("\n========== THRESHOLD COMPARISON ==========")

print("Default threshold:", 0.5)
print("Optimized threshold:", xgb_threshold)

print(
    "Default threshold test F1:",
    round(default_results["f1"], 4)
)

print(
    "Optimized threshold test F1:",
    round(xgb_results["f1"], 4)
)

print("\nConfusion Matrix:")

print(
    np.array(xgb_results["confusion_matrix"])
)

print("\nCandidate model saved:", MODEL_DIR)

print("Evaluation report saved successfully.")