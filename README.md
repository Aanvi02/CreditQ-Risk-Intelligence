# CreditQ — Explainable Credit Risk Analytics

CreditQ is an educational, end-to-end machine learning application for credit risk classification, model evaluation and explainable AI.

## Features

- Credit risk prediction using XGBoost
- Individual and global TreeSHAP explanations
- Validation-based decision threshold optimization
- Logistic Regression and XGBoost performance comparison
- Interactive model analytics dashboard
- What-if scenario simulation
- FastAPI backend with input validation
- Responsive frontend with light and dark themes
- Automated testing with Pytest

## Technology Stack

| Component | Technologies |
|---|---|
| Machine Learning | scikit-learn, XGBoost |
| Data Processing | Pandas, NumPy |
| Explainability | TreeSHAP |
| Backend | Python, FastAPI, Pydantic |
| Frontend | HTML, CSS, JavaScript |
| Testing | Pytest, FastAPI TestClient |

## Dataset and Evaluation

The original dataset contains 32,581 loan records. After removing duplicate records and filtering invalid or conflicting feature records, 32,409 records were retained.

A reproducible stratified training, validation and testing split was used.

| Split | Records |
|---|---:|
| Training | 19,445 |
| Validation | 6,482 |
| Testing | 6,482 |

## Model Performance

| Metric | Logistic Regression | XGBoost |
|---|---:|---:|
| Accuracy | 84.93% | 93.40% |
| Precision | 63.60% | 95.83% |
| Recall | 72.62% | 72.97% |
| F1-score | 0.6781 | 0.8285 |
| ROC-AUC | 0.8715 | 0.9402 |
| PR-AUC | 0.7189 | 0.8922 |

Threshold optimization increased test F1-score from 0.7791 to 0.8285, approximately 6.34% relative improvement, while reducing recall.

## API Endpoints

| Method | Route | Description |
|---|---|---|
| GET | / | Application dashboard |
| GET | /api/health | Model availability |
| POST | /api/predict | Prediction and individual explanations |
| GET | /api/metrics | Model evaluation report |
| GET | /api/global-importance | Global feature importance |

## Installation

Create a Python virtual environment and install the dependencies using `pip install -r requirements.txt`.

Obtain the original dataset from its authorized source and place it in the project root as `credit_risk_dataset.csv`.

Train the models using `python src/train.py`. The training script generates the XGBoost model, fitted preprocessor and evaluation report inside `models/candidate/`.

Start the application using `python -m uvicorn main:app --host 127.0.0.1 --port 8000`.

Open http://127.0.0.1:8000.

## Automated Testing

Run `python -m pytest tests -v`.

The backend test suite contains 21 passing test cases covering input validation, prediction reproducibility, threshold consistency, SHAP additivity, model metrics and global feature importance.

## Limitations

CreditQ is an educational prototype and must not be used to make real lending decisions. The model scores are uncalibrated and have not been independently validated. The evaluation uses an internal split of the available dataset. Loan grade and interest rate are assumed to be available at inference time.

The original dataset and tutorial notebook are not redistributed in this repository.