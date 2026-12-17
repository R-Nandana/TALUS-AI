# TALUS 3.0 — Dataset & Benchmark Provenance Card (`DATASET_CARD.md`)

**Strict Provenance Rule:** Synthetic repository datasets are NEVER presented as real mine telemetry, and natural-slope external monitoring records are NEVER misrepresented as labelled open-pit mine failure datasets.

---

## 1. Repository Synthetic Datasets (Controlled Benchmarking & Software Demo Only)

| Dataset File | Records | Provenance & Generation Mechanism | License / Terms | Known Biases & Limitations |
|---|---:|---|---|---|
| `data/raw/slope_monitoring_synthetic.csv` | 1,200 | Generated programmatically via `scripts/generate_raw_data.py` using infinite-slope FoS equations + Gaussian noise | Repository code/data | Synthetic label circularity: deterministic score (`score = 0.35*(1.5/max(0.4, FoS)) + 0.30*(v/15) + 0.20*(u/120) + 0.15*blast + N(0, 0.08)`) agrees with 90.4167% of stored 4-class labels (`results/synthetic_label_audit.json`). |
| `data/raw/slope_monitoring_raw_field.csv` | 1,245 | Derived from `slope_monitoring_synthetic.csv` with injected missing values, duplicates, sentinels (`-999`, `9999`), text/date noise | Repository code/data | Synthetic field-export simulation; not exported from a real mine dispatch/radar system. |
| `data/processed/cleaned_features.csv` | 1,200 | Output of `scripts/preprocessing.py` cleaning pipeline (`sector_id` S1–S10, 14 core features, 4-class `risk_class` 0–3) | Repository code/data | Shares synthetic circularity; pre-existing preprocessing was audited and fitted inside CV folds in TALUS 3.0 experiments. |
| `data/raw/rock_soil_properties.csv` & `data/processed/rock_soil_clean.csv` | 488 | Generated from illustrative textbook geotechnical parameter distributions | Repository code/data | Not empirical laboratory triaxial/direct-shear test logs from an operating mine. |
| `data/raw/images/*` (8 classes × 40 images) | 320 | Synthetic/procedural texture dataset (`scripts/generate_images.py`), split 256 train / 64 test (`image_split.csv`); normalization `image_channel_stats.json` strictly computed on `train_split_only`. | Repository code/data | Does not represent real rock-mass discontinuities, blast fragmentation, or open-pit hazard imagery; canonical feature extractor (`backend/geological_cv.py`) resolves prior GLCM/edge train-serve skew. |

---

## 2. External Public Real-World Monitoring Dataset (CC-BY-4.0)

### Eggerberg Slope / Gradenbach Landslide Monitoring Dataset (Austria)
- **Citation:** Hagen, K., Zieher, T., Stary, U., Lang, E., Riedl, S., Priesch, G., Pichler, J., & Rojacher, J. (2026). *Groundwater and landslide displacement records of the Eggerberg slope (Gradenbach landslide, Carinthia, Austria)* (v1). Zenodo. https://doi.org/10.5281/zenodo.21033260
- **Provider:** Austrian Research Centre for Forests (BFW), Institute for Natural Hazards
- **License:** **CC-BY-4.0** (verified via Zenodo API record `21033260`)
- **Acquisition Script:** `scripts/download_gradenbach_data.py` -> stored locally under `data/external/gradenbach_zenodo_21033260/`

| File | Bytes | SHA-256 | Content & Role in TALUS 3.0 |
|---|---:|---|---|
| `readme.txt` | 5,339 | `F9FA1F988CF1D3BA252C3020632959D7FD961B25C80807CA890E7A8E43AE5EB4` | Official documentation of boreholes, extensometer resets, and `9999` missing coding |
| `GRD_EXT.csv` | 249,489 | `D858D01323F668A7346EC6B6DB3F29B11DFFB368177A141B69DCF089D0F76DC0` | 12,675 daily wire-extensometer displacement rows (`1979-05-14` to `2024-04-28`), including documented 1995–1999 gap + zero reset (`1999-02-09`) |
| `GRD-BW-8.csv` | 40,600 | `B7E5186DDF26D7ED24FF5BEBA86FE1821BB8108318E3BFDA3F8BA1213AF56AAA` | 1,734 borehole #8 groundwater measurements (`-44.89 m` to `-38.10 m`; contains 535 real `9999` missing/unreliable sentinel rows) |
| `GRD-BW-15.csv` | 41,175 | `FFD174AD184E0D386C34EF7F6451FE89D4A34D8C660AC3312A2F02FC357C9015` | 1,723 paired borehole #15 groundwater measurements (574 real `9999` sentinel rows) |

- **What Gradenbach Validates:**
  1. **Real-world sensor anomaly detection:** Detecting genuine `9999` missing/unreliable codes in `GRD-BW-8`/`GRD-BW-15` and the documented extensometer reset jump (`-288.1 cm` on `1999-02-09`) without false-flagging stationary alpine periods.
  2. **Hydro-kinematic baseline realism:** Stress-testing TALUS 3.0 Sensor Trust fault injection (missingness, noise bursts, drift, stuck channels, cross-sensor conflict) directly on **real non-synthetic** alpine borehole/extensometer windows (`1,114` clean overlapping multi-sensor rows, `1980–2015`).
- **Domain Mismatch & Limitations (Explicit):**
  - Gradenbach is a **natural deep-seated alpine rock slide**, NOT a blasted open-pit mining highwall.
  - Sampling cadence is **weekly/biweekly** for borehole head and daily for extensometer, rather than sub-hourly ground-based SSR/InSAR radar.
  - There are **no** site-specific Mohr-Coulomb bench parameters (`cohesion_kpa`, `friction_angle_deg`, `blast_intensity`), no open-pit Factor of Safety labels, and no 4-class operational TARP labels (`Low`/`Moderate`/`High`/`Critical`).

---

## 3. Published Geotechnical Benchmark Equations & Case Problems (Deterministic Physics Validation)

Implemented in `backend/physics_benchmarks.py`:
1. **Skempton & DeLory (1957)**, *Proc. 4th ICSMFE*: Analytical infinite-slope stability benchmarks (`BM-1` dry cohesionless, `BM-2` saturated parallel seepage `m=1`, `BM-3` cohesive-frictional `c'=12 kPa, m=0.5`).
2. **ACADS Example 1a** (Donald & Giam, 1989; Giam & Donald, 1988): Homogeneous `2H:1V`, `H = 10 m`, `gamma = 20 kN/m^3`, `c' = 3.0 kPa`, `phi' = 19.6 deg` circular limit-equilibrium referee (`FoS = 1.00`, TALUS Bishop critical `0.9964`).
3. **Fredlund & Krahn (1977) / Bishop (1955)**: Pore-water effective-stress degradation check (`r_u = 0.0 -> 0.35`, Bishop `FoS = 0.9964 -> 0.7475`).

---

## 4. Candidate External Sources Evaluated & Excluded

- **NASA Global Landslide Catalog (`scripts/download_nasa_glc.py`):** Event-location inventory without slope geometry, Mohr-Coulomb strength, pore pressure, or FoS truth; historical export timed out / returned 404 in `DATA_CARD.md`; unverified redistribution terms.
- **Commercial Open-Pit Mine Radar + Piezometer + Failure Case-History Datasets:** Proprietary across mining operations; no open-license multi-sensor pre-failure mine highwall dataset with ground-truth TARP labels is publicly available in this environment.

---

## 5. Explicit Inventory of What Remains Unvalidated

Because commercial mine telemetry with labeled highwall failures is unavailable:
1. **True sim-to-real calibration & accuracy gap** for the 4-class ML risk classifier (`Model D` / `MonotonicOrdinalPIMLClassifier`) on real operating open-pit benches remains **unvalidated**.
2. **Real-world warning lead time before catastrophic mine wall collapse** (`temporal.py`) remains **unvalidated** outside synthetic progressive-failure episodes and published benchmark mechanics.
3. **Computer vision hazard detection on real pit photography** (`yolo_detector.py` / material classifier) requires Phase 9 validation audit against real vs. synthetic rock imagery.
