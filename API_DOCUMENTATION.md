# TALUS API Documentation

## Core endpoints

- `GET /health` — service, database, model, and auth status
- `GET /mine/overview` — latest sector records
- `GET /sector/{sector_id}/history` — persisted sector history
- `POST /predict/trust-aware` — authoritative persisted assessment
- `POST /simulate/sensor-fault` — controlled synthetic sensor scenarios
- `POST /assistant/query` — rule-based evidence-grounded assistant
- `GET /assessment/{assessment_id}/report.pdf` — selected assessment PDF
- `GET /assessment/{assessment_id}/report.csv` — selected assessment CSV

## Authentication

Supported roles:

- Demo
- Engineer
- Researcher
- Administrator

Protected prediction and alert actions require Engineer or Administrator
permissions. User management requires Administrator.

## Idempotency

`POST /predict/trust-aware` accepts `idempotency_key` in the JSON body. Repeating
the same key returns the original persisted assessment ID instead of creating a
duplicate record.

## Response contract

Assessment responses include:

- `ml_risk_label`
- `predicted_risk_category`
- `candidate_risk_category`
- `ml_risk_probability`
- `factor_of_safety`
- `overall_data_reliability`
- `prediction_confidence_level`
- `abstained`
- `abstention_reasons`
- `uncertainty`
- `detected_issues`

