# TALUS Serving Model Card

## Intended use

TALUS is an academic decision-support prototype for mine-slope screening,
sensor-trust inspection, and explanation. It is not a certified geotechnical
controller or an autonomous safety system.

## Serving pipeline

- Physics-informed infinite-slope Factor of Safety screening
- Calibrated support-vector classification
- Sensor trust estimation and cleaning
- Bootstrap uncertainty
- Conformal prediction sets
- Abstention and human-review triggers

## Data

The supplied serving and evaluation datasets are synthetic. External
Gradenbach artifacts are used for research validation only.

## Limitations

- No field validation or site calibration is claimed.
- Sensor trust thresholds require site-specific calibration.
- Physics assumptions are screening approximations.
- Experimental TTA, YOLO, and research models are not automatically deployed.
- Qualified geotechnical review is required for every operational decision.

