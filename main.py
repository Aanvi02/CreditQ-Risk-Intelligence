import json

from pathlib import Path
from functools import lru_cache
from typing import Literal

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict


ROOT = Path(__file__).resolve().parent

MODEL_DIR = ROOT / "models" / "candidate"

STATIC_DIR = ROOT / "static"

STATIC_DIR.mkdir(exist_ok=True)

app = FastAPI(
    title="CreditQ",
    version="2.0.0"
)

app.mount(
    "/static",
    StaticFiles(directory=STATIC_DIR),
    name="static"
)


@lru_cache(maxsize=1)
def load_evaluation():

    with open(
        MODEL_DIR / "evaluation.json",
        encoding="utf-8"
    ) as file:

        return json.load(file)


@lru_cache(maxsize=1)
def load_model():

    preprocessor = joblib.load(
        MODEL_DIR / "preprocessor.joblib"
    )

    model = xgb.XGBClassifier()

    model.load_model(
        str(MODEL_DIR / "creditq_xgboost.ubj")
    )

    return preprocessor, model


class CreditInput(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False
    )

    person_age: int = Field(
        ge=18,
        le=100
    )

    person_income: float = Field(gt=0)

    person_home_ownership: Literal[
        "RENT",
        "OWN",
        "MORTGAGE",
        "OTHER"
    ]

    person_emp_length: float | None = Field(
        default=None,
        ge=0,
        le=60
    )

    loan_intent: Literal[
        "PERSONAL",
        "EDUCATION",
        "MEDICAL",
        "VENTURE",
        "HOMEIMPROVEMENT",
        "DEBTCONSOLIDATION"
    ]

    loan_grade: Literal[
        "A",
        "B",
        "C",
        "D",
        "E",
        "F",
        "G"
    ]

    loan_amnt: float = Field(gt=0)

    loan_int_rate: float | None = Field(
        default=None,
        ge=0,
        le=100
    )

    cb_person_default_on_file: Literal[
        "Y",
        "N"
    ]

    cb_person_cred_hist_length: int = Field(
        ge=0
    )


@app.get("/")
def home():

    index = STATIC_DIR / "index.html"

    if index.exists():

        return FileResponse(index)

    return {
        "message": "CreditQ backend is running",
        "docs": "/docs"
    }


@app.get("/api/health")
def health():

    load_model()

    evaluation = load_evaluation()

    return {
        "status": "healthy",
        "model": "XGBoost",
        "threshold": evaluation["threshold"],
        "calibrated": False
    }


@app.get("/api/metrics")
def get_metrics():

    return load_evaluation()


@app.post("/api/predict")
def predict(data: CreditInput):

    preprocessor, model = load_model()

    evaluation = load_evaluation()

    if (
        data.person_emp_length is not None
        and data.person_emp_length > data.person_age
    ):

        raise HTTPException(
            status_code=422,
            detail="Employment length cannot exceed age"
        )

    if data.cb_person_cred_hist_length > data.person_age:

        raise HTTPException(
            status_code=422,
            detail="Credit history length cannot exceed age"
        )

    ratio = data.loan_amnt / data.person_income

    if not np.isfinite(ratio):

        raise HTTPException(
            status_code=422,
            detail="Invalid loan-to-income ratio"
        )

    row = data.model_dump()

    row["loan_percent_income"] = round(
        ratio,
        2
    )

    row = {
        key: np.nan if value is None else value
        for key, value in row.items()
    }

    df = pd.DataFrame(
        [row],
        columns=preprocessor.feature_names_in_
    )

    transformed = preprocessor.transform(df)

    probability = float(
        model.predict_proba(transformed)[0, 1]
    )

    threshold = float(
        evaluation["threshold"]
    )

    predicted_class = int(
        probability >= threshold
    )

    booster = model.get_booster()

    matrix = xgb.DMatrix(transformed)

    contributions = booster.predict(
        matrix,
        pred_contribs=True
    )[0]

    feature_names = (
        preprocessor.get_feature_names_out()
    )

    explanations = [
        {
            "feature": str(name),
            "contribution": float(value)
        }
        for name, value in zip(
            feature_names,
            contributions[:-1]
        )
    ]

    explanations.sort(
        key=lambda item: abs(item["contribution"]),
        reverse=True
    )

    return {
        "model": "XGBoost",
        "predicted_class": predicted_class,
        "class_1_probability": probability,
        "threshold": threshold,
        "calibrated": False,
        "base_value": float(contributions[-1]),
        "shap_contributions": explanations,
        "explanation_unit": "log-odds",
        "disclaimer": (
            "Educational prototype. "
            "Not for real lending decisions."
        )
    }


@lru_cache(maxsize=1)
def calculate_global_importance():

    data_path = ROOT / "credit_risk_dataset.csv"

    report_path = MODEL_DIR / "global_importance.json"

    if not data_path.exists():

        if not report_path.exists():

            raise HTTPException(
                status_code=503,
                detail="Global importance report unavailable"
            )

        with open(
            report_path,
            encoding="utf-8"
        ) as file:

            return json.load(file)

    preprocessor, model = load_model()

    df = pd.read_csv(
        data_path
    ).drop_duplicates()

    df = df[
        df["person_income"] > 0
    ].copy()

    df["loan_percent_income"] = (
        df["loan_amnt"] / df["person_income"]
    ).round(2)

    features = list(
        preprocessor.feature_names_in_
    )

    X = df[features].sample(
        n=min(500, len(df)),
        random_state=42
    )

    transformed = preprocessor.transform(X)

    matrix = xgb.DMatrix(transformed)

    contributions = model.get_booster().predict(
        matrix,
        pred_contribs=True
    )

    importance = np.abs(
        contributions[:, :-1]
    ).mean(axis=0)

    feature_names = (
        preprocessor.get_feature_names_out()
    )

    results = [
        {
            "feature": str(name),
            "importance": float(value)
        }
        for name, value in zip(
            feature_names,
            importance
        )
    ]

    results.sort(
        key=lambda item: item["importance"],
        reverse=True
    )

    return {
        "sample_size": len(X),
        "features": results[:10],
        "unit": "Mean absolute SHAP value in log-odds"
    }


@app.get("/api/global-importance")
def global_importance():

    return calculate_global_importance()