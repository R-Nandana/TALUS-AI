"""
TALUS Physics Engine — Slope Stability Calculation Module
==========================================================
Provides simplified Limit Equilibrium / Infinite Slope stability analysis for open-pit mine slopes.

Formulation & Methodology:
--------------------------
1. Extended Infinite Slope Model with Pore Pressure & Dynamic Loading:
   - Mohr-Coulomb failure criterion: tau_f = c' + sigma_n' * tan(phi')
   - Total Normal Stress: sigma_n = (gamma * H + q) * cos^2(beta)
   - Effective Normal Stress: sigma_n' = max(0.1, sigma_n - u)
   - Shear Mobilized (Driving): tau_m = (gamma * H + q) * (sin(beta) * cos(beta) + k_c)
   - Factor of Safety (FoS): FoS = tau_f / max(0.01, tau_m)

Where:
  H = Slope height (m)
  beta = Slope angle (radians)
  c' = Effective cohesion (kPa)
  phi' = Effective internal friction angle (radians)
  gamma = Rock mass unit weight (kN/m^3)
  u = Pore water pressure (kPa)
  q = Equipment surcharge load (kPa)
  k_c = Blast vibration seismic pseudo-static coefficient (dimensionless, derived from blast intensity)

Assumptions & Limitations:
---------------------------
- Planar translational slip surface assumed parallel to slope surface at depth H.
- Uniform isotropic slope geometry within sector observation depth.
- Simplified pseudo-static approximation for blasting vibration effects.
- Prototype indicator intended for preliminary safety assessment, not replacing 3D numerical modelling or certified geotechnical engineering audits.
"""

import math
from typing import Dict, Any, Tuple

import numpy as np


def calculate_factor_of_safety(
    slope_height_m: float,
    slope_angle_deg: float,
    cohesion_kpa: float,
    friction_angle_deg: float,
    unit_weight_kn_m3: float,
    pore_pressure_kpa: float,
    recent_blasting: int = 0,
    blast_intensity: float = 0.0,
    equipment_load: float = 0.0,
) -> float:
    """
    Calculates the physics-derived Factor of Safety (FoS) for a slope sector.
    Returns float rounded to 3 decimal places.
    """
    # Guard against invalid negative values
    H = max(1.0, float(slope_height_m))
    beta = math.radians(max(5.0, min(85.0, float(slope_angle_deg))))
    c_prime = max(0.0, float(cohesion_kpa))
    phi_prime = math.radians(max(1.0, min(75.0, float(friction_angle_deg))))
    gamma = max(10.0, float(unit_weight_kn_m3))
    u = max(0.0, float(pore_pressure_kpa))
    q = max(0.0, float(equipment_load))
    
    # Pseudo-static blast vibration coefficient (k_c)
    k_c = 0.015 * float(blast_intensity) if recent_blasting == 1 else 0.0
    
    # Weight per unit surface area of slope slice
    weight_term = (gamma * H) + q
    
    # Normal stress on plane
    sigma_n = weight_term * (math.cos(beta) ** 2)
    
    # Effective normal stress (accounting for pore water pressure u)
    sigma_n_effective = max(0.1, sigma_n - u)
    
    # Mohr-Coulomb shear strength available
    tau_strength = c_prime + (sigma_n_effective * math.tan(phi_prime))
    
    # Driving shear stress mobilized
    tau_driving = weight_term * ((math.sin(beta) * math.cos(beta)) + k_c)
    
    if tau_driving <= 0.001:
        fos = 5.0
    else:
        fos = tau_strength / tau_driving
        
    return round(float(fos), 3)


def categorize_physics_stability(fos: float) -> Tuple[str, str]:
    """
    Maps Factor of Safety (FoS) to geotechnical stability category & risk state.
    Returns (Category, Description)
    """
    if fos < 1.0:
        return "Critical", "Statistically Unstable — Driving stress exceeds available shear strength (FoS < 1.0)"
    elif fos < 1.3:
        return "High Risk", "Marginally Stable — Inadequate safety factor for mining operations (1.0 <= FoS < 1.3)"
    elif fos < 1.5:
        return "Moderate Risk", "Conditionally Acceptable — Moderate stability margin, observe under heavy rainfall (1.3 <= FoS < 1.5)"
    else:
        return "Low Risk", "Stable Slope Sector — Adequate safety factor exceeding standard threshold (FoS >= 1.5)"


def run_physics_assessment(input_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Executes complete physics assessment on raw sector dictionary.
    """
    fos = calculate_factor_of_safety(
        slope_height_m=input_data.get("slope_height_m", 50.0),
        slope_angle_deg=input_data.get("slope_angle_deg", 45.0),
        cohesion_kpa=input_data.get("cohesion_kpa", 35.0),
        friction_angle_deg=input_data.get("friction_angle_deg", 30.0),
        unit_weight_kn_m3=input_data.get("unit_weight_kn_m3", 24.0),
        pore_pressure_kpa=input_data.get("pore_pressure_kpa", 40.0),
        recent_blasting=int(input_data.get("recent_blasting", 0)),
        blast_intensity=float(input_data.get("blast_intensity", 0.0)),
        equipment_load=float(input_data.get("equipment_load", 0.0)),
    )
    
    category, description = categorize_physics_stability(fos)
    
    return {
        "factor_of_safety": fos,
        "physics_category": category,
        "physics_description": description,
        "formulation": "Limit Equilibrium Infinite Slope Model with Pore Pressure & Seismic Surcharge",
        **physics_regime_diagnostics(input_data, fos=fos),
    }


def physics_regime_diagnostics(input_data: Dict[str, Any], *, fos: float | None = None) -> Dict[str, Any]:
    """Compute unclamped physical stress indicators and regime flags."""
    H = max(1.0, float(input_data.get("slope_height_m", 50.0)))
    beta = math.radians(max(5.0, min(85.0, float(input_data.get("slope_angle_deg", 45.0)))))
    gamma = max(10.0, float(input_data.get("unit_weight_kn_m3", 24.0)))
    u = max(0.0, float(input_data.get("pore_pressure_kpa", 40.0)))
    q = max(0.0, float(input_data.get("equipment_load", 0.0)))
    recent_blasting = int(input_data.get("recent_blasting", 0))
    blast_intensity = float(input_data.get("blast_intensity", 0.0))

    weight_term = (gamma * H) + q
    sigma_n = weight_term * (math.cos(beta) ** 2)
    sigma_n_unclamped = sigma_n - u
    effective_stress_clamped = sigma_n_unclamped <= 0.1
    pore_pressure_ratio_ru = u / max(1e-6, weight_term)
    k_c = 0.015 * blast_intensity if recent_blasting == 1 else 0.0
    if fos is None:
        fos = calculate_factor_of_safety(
            H, math.degrees(beta),
            float(input_data.get("cohesion_kpa", 35.0)),
            float(input_data.get("friction_angle_deg", 30.0)),
            gamma, u, recent_blasting, blast_intensity, q,
        )

    return {
        "effective_normal_stress_kpa": round(float(sigma_n_unclamped), 3),
        "effective_stress_clamped": bool(effective_stress_clamped),
        "pore_pressure_ratio_ru": round(float(pore_pressure_ratio_ru), 4),
        "mobilized_demand_ratio": round(float(1.0 / max(0.15, fos)), 4),
        "blast_seismic_coefficient": round(float(k_c), 4),
    }


def calculate_skempton_delory_fos(
    *,
    depth_m: float,
    slope_angle_deg: float,
    cohesion_kpa: float,
    friction_angle_deg: float,
    unit_weight_kn_m3: float,
    pore_pressure_ratio_m: float = 0.0,
    water_unit_weight_kn_m3: float = 9.81,
) -> float:
    """Analytical Skempton & DeLory (1957) infinite-slope FoS with parallel seepage.

    m = h_w / z in [0, 1] is the fraction of slip depth below the phreatic surface.
    """
    z = max(0.1, float(depth_m))
    beta = math.radians(max(1.0, min(89.0, float(slope_angle_deg))))
    c_prime = max(0.0, float(cohesion_kpa))
    phi_prime = math.radians(max(0.1, min(89.0, float(friction_angle_deg))))
    gamma = max(1.0, float(unit_weight_kn_m3))
    m = max(0.0, min(1.0, float(pore_pressure_ratio_m)))
    gamma_w = max(0.0, float(water_unit_weight_kn_m3))

    sigma_n = gamma * z * (math.cos(beta) ** 2)
    u_parallel = m * gamma_w * z * (math.cos(beta) ** 2)
    sigma_eff = max(0.0, sigma_n - u_parallel)
    tau_f = c_prime + sigma_eff * math.tan(phi_prime)
    tau_m = gamma * z * math.sin(beta) * math.cos(beta)
    return float(tau_f / max(1e-9, tau_m))


def engineer_physics_features(df_or_row: Any) -> Any:
    """Append domain-derived geotechnical features to a DataFrame or dict."""
    import pandas as pd

    is_dict = isinstance(df_or_row, dict)
    df = pd.DataFrame([df_or_row]) if is_dict else df_or_row.copy()

    beta = np.radians(np.clip(df["slope_angle_deg"].astype(float), 5.0, 85.0))
    weight_term = df["unit_weight_kn_m3"].astype(float) * df["slope_height_m"].astype(float) + df["equipment_load"].astype(float)
    sigma_n = weight_term * (np.cos(beta) ** 2)
    u = np.maximum(0.0, df["pore_pressure_kpa"].astype(float))
    fos = np.maximum(0.15, df["factor_of_safety"].astype(float))
    rb = (df["recent_blasting"].astype(float) > 0.5).astype(float)
    kc = 0.015 * df["blast_intensity"].astype(float) * rb

    df["effective_normal_stress_kpa"] = sigma_n - u
    df["pore_pressure_ratio_ru"] = u / np.maximum(1e-6, weight_term)
    df["mobilized_demand_ratio"] = 1.0 / fos
    df["blast_seismic_demand"] = kc * weight_term
    df["hydro_kinematic_coupling"] = df["pore_pressure_ratio_ru"] * df["deformation_rate_mm_day"].astype(float)

    return df.iloc[0].to_dict() if is_dict else df


if __name__ == "__main__":
    test_input = {
        "slope_height_m": 60,
        "slope_angle_deg": 45,
        "cohesion_kpa": 30,
        "friction_angle_deg": 28,
        "unit_weight_kn_m3": 25,
        "pore_pressure_kpa": 120,
        "recent_blasting": 1,
        "blast_intensity": 6.5,
        "equipment_load": 40.0,
    }
    res = run_physics_assessment(test_input)
    print("Physics Assessment Test Result:")
    print(res)
