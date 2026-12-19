import math

import pytest
from fastapi.testclient import TestClient

from main import app


client = TestClient(app)

sample = {
    "person_age": 30,
    "person_income": 60000,
    "person_home_ownership": "RENT",
    "person_emp_length": 5,
    "loan_intent": "EDUCATION",
    "loan_grade": "B",
    "loan_amnt": 10000,
    "loan_int_rate": 12.5,
    "cb_person_default_on_file": "N",
    "cb_person_cred_hist_length": 6
}


def test_home_page():

    response = client.get("/")

    assert response.status_code == 200

    assert "CreditQ" in response.text


def test_health_endpoint():

    response = client.get("/api/health")

    assert response.status_code == 200

    data = response.json()

    assert data["status"] == "healthy"

    assert data["model"] == "XGBoost"

    assert 0 <= data["threshold"] <= 1


def test_valid_prediction():

    response = client.post(
        "/api/predict",
        json=sample
    )

    assert response.status_code == 200

    data = response.json()

    assert data["predicted_class"] in [0, 1]

    assert 0 <= data["class_1_probability"] <= 1

    assert data["model"] == "XGBoost"


@pytest.mark.parametrize(
    "field,value",
    [
        ("person_age", -5),
        ("person_income", 0),
        ("loan_amnt", -1000),
        ("loan_grade", "Z"),
        ("person_home_ownership", "INVALID"),
        ("person_emp_length", 40),
        ("cb_person_cred_hist_length", 50)
    ]
)
def test_invalid_input(field, value):

    payload = sample.copy()

    payload[field] = value

    response = client.post(
        "/api/predict",
        json=payload
    )

    assert response.status_code == 422


def test_missing_required_field():

    payload = sample.copy()

    payload.pop("person_income")

    response = client.post(
        "/api/predict",
        json=payload
    )

    assert response.status_code == 422


def test_missing_optional_values():

    payload = sample.copy()

    payload["person_emp_length"] = None

    payload["loan_int_rate"] = None

    response = client.post(
        "/api/predict",
        json=payload
    )

    assert response.status_code == 200


def test_unexpected_field():

    payload = sample.copy()

    payload["loan_status"] = 1

    response = client.post(
        "/api/predict",
        json=payload
    )

    assert response.status_code == 422


def test_threshold_consistency():

    response = client.post(
        "/api/predict",
        json=sample
    )

    data = response.json()

    expected_class = int(
        data["class_1_probability"]
        >= data["threshold"]
    )

    assert data["predicted_class"] == expected_class


def test_saved_threshold_consistency():

    evaluation = client.get(
        "/api/metrics"
    ).json()

    prediction = client.post(
        "/api/predict",
        json=sample
    ).json()

    assert prediction["threshold"] == pytest.approx(
        evaluation["threshold"]
    )


def test_prediction_reproducibility():

    first = client.post(
        "/api/predict",
        json=sample
    ).json()

    second = client.post(
        "/api/predict",
        json=sample
    ).json()

    assert first[
        "class_1_probability"
    ] == pytest.approx(
        second["class_1_probability"]
    )


def test_shap_explanations():

    response = client.post(
        "/api/predict",
        json=sample
    )

    data = response.json()

    explanations = data["shap_contributions"]

    assert len(explanations) > 0

    assert all(
        math.isfinite(
            item["contribution"]
        )
        for item in explanations
    )


def test_shap_additivity():

    data = client.post(
        "/api/predict",
        json=sample
    ).json()

    raw_output = data["base_value"] + sum(
        item["contribution"]
        for item in data["shap_contributions"]
    )

    reconstructed_probability = (
        1 / (1 + math.exp(-raw_output))
    )

    assert reconstructed_probability == pytest.approx(
        data["class_1_probability"],
        abs=0.0001
    )


def test_model_metrics():

    response = client.get("/api/metrics")

    assert response.status_code == 200

    data = response.json()

    assert "test_metrics" in data

    assert "baseline_test_metrics" in data

    assert "default_threshold_metrics" in data

    metrics = data["test_metrics"]

    for metric in [
        "accuracy",
        "precision",
        "recall",
        "f1",
        "roc_auc",
        "pr_auc"
    ]:

        assert 0 <= metrics[metric] <= 1


def test_confusion_matrix_consistency():

    data = client.get("/api/metrics").json()

    matrix = data[
        "test_metrics"
    ]["confusion_matrix"]

    total = sum(
        sum(row)
        for row in matrix
    )

    assert total == data["test_records"]


def test_global_feature_importance():

    response = client.get(
        "/api/global-importance"
    )

    assert response.status_code == 200

    data = response.json()

    assert 0 < data["sample_size"] <= 500

    features = data["features"]

    assert 0 < len(features) <= 10

    values = [
        item["importance"]
        for item in features
    ]

    assert all(
        math.isfinite(value) and value >= 0
        for value in values
    )

    assert values == sorted(
        values,
        reverse=True
    )