# TALUS AI 4.0 — Test Report

Test date: 2026-12-17

## Summary

| Test area | Expected behavior | Actual behavior | Result |
|---|---|---|---|
| Full Python suite | No regressions across API, auth, database, physics, ML, sensor, research, and frontend visualization tests | 88 tests passed; 9 warnings | PASS |
| Frontend type check | No TypeScript errors | `npm run typecheck` passed | PASS |
| Frontend production build | Production bundle builds successfully | `npm run build` passed | PASS |
| Sensor fault scenarios | All nine controlled scenarios return meaningful trust and temporal results | All nine returned HTTP 200 with valid risk/reliability fields | PASS |
| Assistant supported questions | Required questions return human-readable text and supported intents | 11 required questions returned supported intents and no raw JSON | PASS |
| Idempotent trust-aware save | Repeated submission with the same key creates one assessment record | Two requests returned the same `saved_db_id` | PASS |
| Alert lifecycle | Open -> Acknowledged -> Under Review -> Resolved | API test verified acknowledge and under-review transitions | PASS |
| New roles | Demo, Engineer, Researcher, and Administrator roles are accepted | Role test passed for Demo, Researcher, and Administrator | PASS |
| Persisted assessment reports | PDF and CSV downloads correspond to the selected assessment ID | PDF and CSV endpoints returned HTTP 200 with correct media types | PASS |
| Preview SPA route | `/app/mission-control` serves the built application | Preview server returned HTTP 200 | PASS |

## Detailed Verification

### Python

Command:

```text
.venv\Scripts\python.exe -m pytest -q
```

Result:

```text
88 passed, 9 warnings in 28.63s
```

Warnings are limited to persisted-model compatibility notices and NumPy
deprecation behavior. The trust-aware bundle and material classifier were
retrained with the current scikit-learn runtime to remove the sensor endpoint's
serialization failure.

### Frontend

Commands:

```text
npm run typecheck --prefix web
npm run build --prefix web
```

Both commands passed. The production build emits a bundle-size warning only.

### Sensor fault endpoint

The direct route reproduction initially failed with:

```text
AttributeError: 'SimpleImputer' object has no attribute '_fill_dtype'
```

The persisted trust-aware bundle was serialized by an older scikit-learn
runtime. Rebuilding it with the pinned runtime resolved the failure. All nine
scenario identifiers now execute successfully.

### Remaining Issues

- Browser-based end-to-end interaction tests and responsive-layout automation
  have not been completed in this session.
- WebGL unavailable and reduced-motion paths need browser-device verification.
- A production preview deployment was not created because deployment tooling
  was not available in the session.
- External validation remains experimental and site recalibration is required.

