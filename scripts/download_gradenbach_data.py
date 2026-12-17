"""Download and verify the public CC-BY-4.0 Gradenbach landslide monitoring dataset.

Source:
  Hagen, K., Zieher, T., Stary, U., Lang, E., Riedl, S., Priesch, G.,
  Pichler, J., & Rojacher, J. (2026). Groundwater and landslide displacement
  records of the Eggerberg slope (Gradenbach landslide, Carinthia, Austria)
  (Version v1) [Data set]. Zenodo. https://doi.org/10.5281/zenodo.21033260

License: Creative Commons Attribution 4.0 International (CC-BY-4.0).
This dataset documents a natural alpine deep-seated rock slide, NOT an open-pit
mine, and has no TALUS 4-class TARP labels or site-specific Factor of Safety.
It is used strictly to validate Sensor Trust Engine and Temporal Trend logic on
real field groundwater-displacement telemetry (with documented gaps, resets,
and 9999 sentinel values).
"""
from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
from typing import Dict, List
from urllib.error import URLError
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
EXTERNAL_DIR = ROOT / "data" / "external" / "gradenbach_zenodo_21033260"
MANIFEST_PATH = EXTERNAL_DIR / "manifest.json"
ZENODO_RECORD_ID = "21033260"
ZENODO_DOI = "10.5281/zenodo.21033260"
LICENSE_ID = "CC-BY-4.0"

FILES_TO_FETCH: Dict[str, str] = {
    "readme.txt": "https://zenodo.org/api/records/21033260/files/readme.txt/content",
    "GRD_EXT.csv": "https://zenodo.org/api/records/21033260/files/GRD_EXT.csv/content",
    "GRD-BW-8.csv": "https://zenodo.org/api/records/21033260/files/GRD-BW-8.csv/content",
    "GRD-BW-15.csv": "https://zenodo.org/api/records/21033260/files/GRD-BW-15.csv/content",
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest().upper()


def parse_gradenbach_extensometer(csv_path: Path) -> pd.DataFrame:
    """Parse Gradenbach extensometer semicolon-delimited CSV with header metadata."""
    lines = csv_path.read_text(encoding="utf-8", errors="replace").splitlines()
    hdr_idx = next(i for i, line in enumerate(lines) if line.startswith("date;"))
    df = pd.read_csv(io.StringIO("\n".join(lines[hdr_idx:])), sep=";")
    df["date"] = pd.to_datetime(df["date"])
    df["distance_cm"] = pd.to_numeric(df["distance"], errors="coerce")
    df["displacement_mm"] = df["distance_cm"] * 10.0
    df["registration_code"] = pd.to_numeric(df["registration"], errors="coerce")
    return df[["date", "distance_cm", "displacement_mm", "registration_code"]].sort_values("date").reset_index(drop=True)


def parse_gradenbach_borehole(csv_path: Path) -> pd.DataFrame:
    """Parse Gradenbach borehole CSV, preserving raw 9999 sentinels in a flag column."""
    lines = csv_path.read_text(encoding="utf-8", errors="replace").splitlines()
    hdr_idx = next(i for i, line in enumerate(lines) if line.startswith("date;"))
    df = pd.read_csv(io.StringIO("\n".join(lines[hdr_idx:])), sep=";")
    df["date"] = pd.to_datetime(df["date"])
    df["temp_raw"] = pd.to_numeric(df["temp"], errors="coerce")
    df["depth_raw_m"] = pd.to_numeric(df["depth"], errors="coerce")
    df["is_sentinel_9999"] = (df["depth_raw_m"] >= 9998.0) | (df["temp_raw"] >= 9998.0)
    df["depth_clean_m"] = np.where(df["depth_raw_m"] >= 9998.0, np.nan, df["depth_raw_m"])
    return df[["date", "temp_raw", "depth_raw_m", "depth_clean_m", "is_sentinel_9999"]].sort_values("date").reset_index(drop=True)


def download_gradenbach_dataset(output_dir: Path = EXTERNAL_DIR, force: bool = False) -> Dict[str, object]:
    """Download CC-BY-4.0 Gradenbach files atomically and write a SHA-256 manifest."""
    output_dir.mkdir(parents=True, exist_ok=True)
    files_meta: List[Dict[str, object]] = []

    for filename, url in FILES_TO_FETCH.items():
        target = output_dir / filename
        if target.exists() and not force:
            raw = target.read_bytes()
            files_meta.append({
                "filename": filename,
                "url": url,
                "bytes": len(raw),
                "sha256": sha256_bytes(raw),
                "cached": True,
            })
            continue

        req = Request(url, headers={"User-Agent": "TALUS3-research-validator/1.0"})
        try:
            with urlopen(req, timeout=45) as resp:
                raw = resp.read()
        except URLError as exc:
            raise RuntimeError(f"Failed to download {filename} from {url}: {exc}") from exc

        tmp = target.with_suffix(target.suffix + ".tmp")
        try:
            tmp.write_bytes(raw)
            tmp.replace(target)
        finally:
            if tmp.exists():
                tmp.unlink()

        files_meta.append({
            "filename": filename,
            "url": url,
            "bytes": len(raw),
            "sha256": sha256_bytes(raw),
            "cached": False,
        })

    manifest = {
        "dataset_name": "Groundwater and landslide displacement records of the Eggerberg slope (Gradenbach)",
        "zenodo_record_id": ZENODO_RECORD_ID,
        "doi": ZENODO_DOI,
        "license": LICENSE_ID,
        "citation": (
            "Hagen, K., Zieher, T., Stary, U., Lang, E., Riedl, S., Priesch, G., "
            "Pichler, J., & Rojacher, J. (2026). Groundwater and landslide displacement records "
            "of the Eggerberg slope (Gradenbach landslide, Carinthia, Austria) (v1). Zenodo. "
            "https://doi.org/10.5281/zenodo.21033260"
        ),
        "domain_notes": (
            "Natural alpine deep-seated rock slide (Austria). Contains real field data gaps "
            "(1995-1999), an extensometer zero-reset discontinuity after the gap, and 9999 sentinel values."
        ),
        "files": files_meta,
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def main() -> None:
    manifest = download_gradenbach_dataset()
    ext_df = parse_gradenbach_extensometer(EXTERNAL_DIR / "GRD_EXT.csv")
    bw8_df = parse_gradenbach_borehole(EXTERNAL_DIR / "GRD-BW-8.csv")
    bw15_df = parse_gradenbach_borehole(EXTERNAL_DIR / "GRD-BW-15.csv")
    summary = {
        "manifest_path": str(MANIFEST_PATH),
        "license": manifest["license"],
        "doi": manifest["doi"],
        "extensometer_rows": int(len(ext_df)),
        "bw8_rows": int(len(bw8_df)),
        "bw8_sentinel_9999_count": int(bw8_df["is_sentinel_9999"].sum()),
        "bw15_rows": int(len(bw15_df)),
        "bw15_sentinel_9999_count": int(bw15_df["is_sentinel_9999"].sum()),
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
