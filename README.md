# CreditQ — Explainable Credit Risk Intelligence

[![CreditQ CI](https://github.com/Aanvi02/CreditQ-Risk-Intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/Aanvi02/CreditQ-Risk-Intelligence/actions/workflows/ci.yml)

An end-to-end explainable machine learning application for credit risk classification, combining predictive modeling, feature-level interpretability, reproducible evaluation and interactive risk analytics.


## Application Screenshots

### Risk Assessment

![CreditQ Risk Assessment](screenshots/risk-assessment.png)

### Model Performance Analytics

![CreditQ Model Analytics](screenshots/model-analytics.png)

### Explainable AI — Global Feature Importance

![CreditQ TreeSHAP Explainability](screenshots/explainability.png)

## Key Features

- XGBoost-based credit risk classification
- Local and global TreeSHAP explanations
- Validation-driven decision threshold optimization
- Comparative model performance analysis
- Interactive what-if scenario simulation
- Real-time prediction through FastAPI REST APIs
- Responsive analytics dashboard with light and dark themes
- Pretrained model inference without the original dataset
- Automated backend testing and continuous integration

## Model Performance

| Metric | Logistic Regression | XGBoost |
|---|---:|---:|
| Accuracy | 84.93% | **93.40%** |
| Precision | 63.60% | **95.83%** |
| Recall | 72.62% | **72.97%** |
| F1-score | 0.6781 | **0.8285** |
| ROC-AUC | 0.8715 | **0.9402** |
| PR-AUC | 0.7189 | **0.8922** |

Results are calculated on an internal test set of 6,482 records.

## System Architecture

```mermaid
flowchart TD
    A[Interactive Dashboard] --> B[FastAPI Backend]
    B --> C[Pydantic Input Validation]
    C --> D[Preprocessing Pipeline]
    D --> E[XGBoost Classifier]
    E --> F[Prediction Score]
    F --> G[Optimized Threshold]
    E --> H[Local TreeSHAP]
    G --> I[Assessment Results]
    H --> I
    I --> A
    J[Evaluation Report] --> B
    K[Global SHAP Report] --> B
```

## Machine Learning Methodology

### Data Preparation

The original dataset contains 32,581 loan records. After removing 165 duplicate records and filtering invalid or conflicting feature records, 32,409 records were retained.

Data processing includes:

- Duplicate and invalid record removal
- Median imputation for numerical variables
- Categorical encoding using One-Hot Encoding
- Loan-to-income ratio feature engineering
- Class imbalance handling through class weights
- Stratified train-validation-test splitting

Preprocessing parameters and model parameters are fitted using training data.

### Dataset Distribution

| Split | Records | Percentage |
|---|---:|---:|
| Training | 19,445 | 60% |
| Validation | 6,482 | 20% |
| Testing | 6,482 | 20% |

The positive class accounts for approximately 21.9% of the test set.

### Threshold Optimization

The classification threshold was selected by maximizing F1-score on the validation dataset and subsequently evaluated on the test dataset.

| Metric | Default Threshold | Optimized Threshold |
|---|---:|---:|
| Threshold | 0.5000 | 0.7396 |
| Accuracy | 90.14% | 93.40% |
| Precision | 76.36% | 95.83% |
| Recall | 79.53% | 72.97% |
| F1-score | 0.7791 | 0.8285 |

Threshold optimization achieved an approximately 6.34% relative improvement in test F1-score, with a precision-recall trade-off.

## Explainable AI

### Local Explainability

Individual TreeSHAP contributions identify which transformed input features increase or decrease the raw model output.

### Global Explainability

Global feature importance is computed using the mean absolute TreeSHAP contributions across a reproducible reference sample of 500 records.

A saved global importance report allows the dashboard to operate without redistributing the original dataset.

SHAP contributions are expressed in log-odds and should not be interpreted as causal effects or direct probability changes.

## Application Modules

| Module | Description |
|---|---|
| Overview | Project summary and backend status |
| Risk Assessment | Input validation, prediction and feature explanations |
| Explainability | Local and global TreeSHAP visualizations |
| Model Analytics | Model comparison, threshold analysis and confusion matrix |
| Scenario Simulator | Comparison of predictions for hypothetical input changes |

## Technology Stack

| Component | Technologies |
|---|---|
| Machine Learning | scikit-learn, XGBoost |
| Data Processing | Pandas, NumPy |
| Explainability | TreeSHAP |
| Backend | Python, FastAPI, Pydantic |
| Frontend | HTML, CSS, JavaScript |
| Model Persistence | Joblib, XGBoost UBJSON |
| Testing | Pytest, FastAPI TestClient |
| Continuous Integration | GitHub Actions |

## Project Structure

```text
CreditQ-Risk-Intelligence/
├── .github/
│   └── workflows/
│       └── ci.yml
├── models/
│   └── candidate/
│       ├── creditq_xgboost.ubj
│       ├── preprocessor.joblib
│       ├── evaluation.json
│       └── global_importance.json
├── src/
│   └── train.py
├── static/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── tests/
│   └── test_creditq.py
├── main.py
├── requirements.txt
├── .gitignore
└── README.md
```

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Application dashboard |
| GET | `/api/health` | Model availability and configuration |
| POST | `/api/predict` | Classification and individual explanations |
| GET | `/api/metrics` | Model evaluation report |
| GET | `/api/global-importance` | Global feature importance |

Interactive API documentation is available at `/docs`.

## Installation and Usage

The application was developed and tested using Python 3.13.

### Create a Virtual Environment

```powershell
python -m venv .venv

.\.venv\Scripts\Activate.ps1
```

### Install Dependencies

```powershell
python -m pip install -r requirements.txt
```

### Run the Application

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Open:

http://127.0.0.1:8000

The pretrained model, fitted preprocessor and saved evaluation reports are included. The original dataset is not required for running the dashboard.

## Retraining

Obtain the original dataset from its authorized source and place the CSV file in the project root as `credit_risk_dataset.csv`.

Run:

```powershell
python src/train.py
```

Regenerate the global importance report after retraining:

```powershell
python -c "import json; from main import calculate_global_importance, MODEL_DIR; (MODEL_DIR / 'global_importance.json').write_text(json.dumps(calculate_global_importance(), indent=2), encoding='utf-8')"
```

## Automated Testing

Run:

```powershell
python -m pytest tests -v
```

The backend test suite contains 21 passing test cases covering:

- API availability
- Prediction functionality
- Input validation
- Missing-value handling
- Prediction reproducibility
- Threshold consistency
- SHAP additivity
- Model evaluation consistency
- Global feature importance

GitHub Actions automatically runs the test suite on repository updates and pull requests.

## Limitations and Responsible AI

- CreditQ is an educational prototype, not a production lending system.
- Model scores are uncalibrated and have not been independently validated.
- Evaluation results are based on an internal dataset split.
- Loan grade and interest rate are assumed to be available at inference time.
- Features such as age and home ownership may contribute to unequal outcomes across groups. No formal fairness audit has been performed.
- Model explanations describe associations learned by the classifier and do not establish causality.

CreditQ must not be used for real loan approval, rejection or lending decisions.

## Attribution

The initial machine learning experimentation was tutorial-assisted. The application integration, reproducible evaluation pipeline, threshold optimization, explainability dashboard, scenario simulator and automated testing were developed as project extensions.

The original dataset and tutorial notebook are not redistributed in this repository.