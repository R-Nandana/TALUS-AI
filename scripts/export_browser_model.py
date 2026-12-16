"""Run from repository root after retraining the multiclass RBF classifier."""
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from backend import predictor as p

p.load_predictor()
m, scale = p._MODEL, p._PREPROCESSOR
assert m.kernel == "rbf" and list(m.classes_) == list(range(4))
data = dict(names=scale.feature_names, means=scale.means, std=scale.stds,
            vectors=m.support_vectors_.tolist(), gamma=m._gamma,
            coefficients=m.dual_coef_.tolist(), intercept=m.intercept_.tolist(),
            counts=m.n_support_.tolist(), labels=p._METADATA["class_labels"])
(root / "web/public/classifier.json").write_text(json.dumps(data, separators=(',', ':')))
