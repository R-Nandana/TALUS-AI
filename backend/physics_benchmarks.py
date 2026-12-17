"""Published Geotechnical Benchmark Verification Suite for TALUS 3.0.

Reproduces published analytical and circular limit-equilibrium benchmark cases
using TALUS's actual physics and research solvers:
  1. Skempton & DeLory (1957) Dry Cohesionless Infinite Slope
  2. Skempton & DeLory (1957) Parallel Seepage Infinite Slope (m = 1.0)
  3. Skempton & DeLory (1957) Cohesive-Frictional Infinite Slope with Pore Pressure
  4. ACADS Example 1a (Donald & Giam, 1989; 1992) Homogeneous Dry Slope (FoS = 1.00)
  5. Fredlund & Krahn (1977) Circular Multi-Slice Bishop vs. Janbu Ordering Check
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from backend.physics import calculate_factor_of_safety, calculate_skempton_delory_fos
from backend.research import Slice, bishop_simplified, janbu_simplified


def generate_homogeneous_circular_slices(
    *,
    height_m: float,
    slope_ratio_h_to_v: float,
    xc_m: float,
    yc_m: float,
    radius_m: float,
    unit_weight_kn_m3: float,
    cohesion_kpa: float,
    friction_angle_deg: float,
    ru_pore_pressure_ratio: float = 0.0,
    n_slices: int = 30,
) -> Optional[List[Slice]]:
    """Discretize a circular slip surface through a simple homogeneous slope.

    Coordinate system: toe at (0, 0), slope rises to crest at (x_crest, height_m)
    where x_crest = slope_ratio_h_to_v * height_m.
    """
    x_crest = slope_ratio_h_to_v * height_m

    def surface_y(x: float) -> float:
        if x <= 0.0:
            return 0.0
        if x >= x_crest:
            return height_m
        return (x / x_crest) * height_m

    def circle_bottom_y(x: float) -> Optional[float]:
        dx = x - xc_m
        inside = radius_m ** 2 - dx ** 2
        if inside <= 0.0:
            return None
        return yc_m - math.sqrt(inside)

    # Find entry (left) and exit (right) intersections where surface_y(x) >= circle_bottom_y(x)
    xs_scan = np.linspace(xc_m - radius_m + 1e-4, xc_m + radius_m - 1e-4, 2000)
    active_xs = []
    for x in xs_scan:
        yb = circle_bottom_y(float(x))
        if yb is not None and surface_y(float(x)) > yb + 1e-4:
            active_xs.append(float(x))
    if len(active_xs) < 10:
        return None

    x_left, x_right = active_xs[0], active_xs[-1]
    if x_right - x_left < 0.5:
        return None

    edges = np.linspace(x_left, x_right, n_slices + 1)
    slices: List[Slice] = []
    for i in range(n_slices):
        xa, xb = float(edges[i]), float(edges[i + 1])
        xm = 0.5 * (xa + xb)
        width = xb - xa
        y_top = surface_y(xm)
        y_bot = circle_bottom_y(xm)
        if y_bot is None or y_top <= y_bot + 1e-5:
            continue
        h_slice = y_top - y_bot
        # Circle tangent angle alpha: sin(alpha) = (xm - xc) / R
        sin_a = max(-0.95, min(0.95, (xm - xc_m) / radius_m))
        alpha_deg = math.degrees(math.asin(sin_a))
        weight = unit_weight_kn_m3 * h_slice * width
        u_kpa = ru_pore_pressure_ratio * unit_weight_kn_m3 * h_slice
        slices.append(
            Slice(
                weight_kn=weight,
                base_angle_deg=alpha_deg,
                width_m=width,
                cohesion_kpa=cohesion_kpa,
                friction_angle_deg=friction_angle_deg,
                pore_pressure_kpa=u_kpa,
            )
        )
    if len(slices) < 5:
        return None
    return slices


def search_critical_bishop_circle(
    *,
    height_m: float,
    slope_ratio_h_to_v: float,
    unit_weight_kn_m3: float,
    cohesion_kpa: float,
    friction_angle_deg: float,
    n_slices: int = 30,
) -> Dict[str, Any]:
    """Grid search for the critical circular slip surface minimizing Bishop Simplified FoS."""
    x_crest = slope_ratio_h_to_v * height_m
    best_fos = float("inf")
    best_janbu = float("inf")
    best_circle: Dict[str, float] = {}

    for xc in np.linspace(0.1 * x_crest, 0.85 * x_crest, 10):
        for yc in np.linspace(1.1 * height_m, 2.4 * height_m, 10):
            # Toe-circle and slope-circle radii
            r_toe = math.hypot(xc, yc)
            for r_mult in (0.95, 1.0, 1.05, 1.12):
                r = r_toe * r_mult
                slices = generate_homogeneous_circular_slices(
                    height_m=height_m,
                    slope_ratio_h_to_v=slope_ratio_h_to_v,
                    xc_m=float(xc),
                    yc_m=float(yc),
                    radius_m=float(r),
                    unit_weight_kn_m3=unit_weight_kn_m3,
                    cohesion_kpa=cohesion_kpa,
                    friction_angle_deg=friction_angle_deg,
                    n_slices=n_slices,
                )
                if not slices:
                    continue
                try:
                    fos_b = bishop_simplified(slices)
                    fos_j = janbu_simplified(slices)
                    if 0.2 <= fos_b < best_fos:
                        best_fos = fos_b
                        best_janbu = fos_j
                        best_circle = {
                            "xc_m": round(float(xc), 3),
                            "yc_m": round(float(yc), 3),
                            "radius_m": round(float(r), 3),
                            "n_slices": len(slices),
                        }
                except (ValueError, RuntimeError):
                    continue

    return {
        "bishop_simplified_min_fos": round(float(best_fos), 4),
        "janbu_uncorrected_fos_at_critical": round(float(best_janbu), 4),
        "critical_circle": best_circle,
    }


def run_published_benchmarks() -> List[Dict[str, Any]]:
    """Run and verify TALUS physics solvers against published geotechnical benchmarks."""
    results: List[Dict[str, Any]] = []

    # 1. Skempton & DeLory (1957) dry cohesionless infinite slope: FoS = tan(phi') / tan(beta)
    beta_1 = 30.0
    phi_1 = 36.0
    expected_1 = math.tan(math.radians(phi_1)) / math.tan(math.radians(beta_1))
    computed_1 = calculate_factor_of_safety(
        slope_height_m=15.0,
        slope_angle_deg=beta_1,
        cohesion_kpa=0.0,
        friction_angle_deg=phi_1,
        unit_weight_kn_m3=20.0,
        pore_pressure_kpa=0.0,
    )
    results.append({
        "benchmark_id": "BM-1",
        "reference": "Skempton & DeLory (1957), Proc. 4th ICSMFE — Dry cohesionless infinite slope (c'=0, u=0)",
        "method": "Infinite Slope (backend/physics.py)",
        "expected_fos": round(expected_1, 4),
        "computed_fos": computed_1,
        "abs_error": round(abs(computed_1 - expected_1), 4),
        "tolerance": 0.002,
        "passed": abs(computed_1 - expected_1) <= 0.002,
    })

    # 2. Skempton & DeLory (1957) steady parallel seepage at surface (m=1, c'=0):
    # FoS = ((gamma - gamma_w) / gamma) * tan(phi') / tan(beta)
    gamma_2 = 20.0
    gamma_w = 9.81
    beta_2 = 20.0
    phi_2 = 34.0
    expected_2 = ((gamma_2 - gamma_w) / gamma_2) * math.tan(math.radians(phi_2)) / math.tan(math.radians(beta_2))
    computed_2 = calculate_skempton_delory_fos(
        depth_m=10.0,
        slope_angle_deg=beta_2,
        cohesion_kpa=0.0,
        friction_angle_deg=phi_2,
        unit_weight_kn_m3=gamma_2,
        pore_pressure_ratio_m=1.0,
        water_unit_weight_kn_m3=gamma_w,
    )
    # Cross-check with calculate_factor_of_safety using u = gamma_w * H * cos^2(beta)
    u_par = gamma_w * 10.0 * (math.cos(math.radians(beta_2)) ** 2)
    computed_2_baseline = calculate_factor_of_safety(
        slope_height_m=10.0,
        slope_angle_deg=beta_2,
        cohesion_kpa=0.0,
        friction_angle_deg=phi_2,
        unit_weight_kn_m3=gamma_2,
        pore_pressure_kpa=u_par,
    )
    results.append({
        "benchmark_id": "BM-2",
        "reference": "Skempton & DeLory (1957), Proc. 4th ICSMFE — Saturated parallel seepage (m=1, c'=0)",
        "method": "Infinite Slope Parallel Seepage (backend/physics.py)",
        "expected_fos": round(expected_2, 4),
        "computed_fos": round(computed_2, 4),
        "baseline_fos_match": computed_2_baseline,
        "abs_error": round(abs(computed_2 - expected_2), 6),
        "tolerance": 0.002,
        "passed": abs(computed_2 - expected_2) <= 0.001 and abs(computed_2_baseline - expected_2) <= 0.002,
    })

    # 3. Skempton & DeLory (1957) Cohesive-Frictional Infinite Slope with m=0.5
    z_3, beta_3, c_3, phi_3, gamma_3, m_3 = 8.0, 25.0, 12.0, 28.0, 19.5, 0.5
    b_rad, p_rad = math.radians(beta_3), math.radians(phi_3)
    expected_3 = (c_3 + (gamma_3 - m_3 * 9.81) * z_3 * (math.cos(b_rad) ** 2) * math.tan(p_rad)) / (
        gamma_3 * z_3 * math.sin(b_rad) * math.cos(b_rad)
    )
    computed_3 = calculate_skempton_delory_fos(
        depth_m=z_3, slope_angle_deg=beta_3, cohesion_kpa=c_3,
        friction_angle_deg=phi_3, unit_weight_kn_m3=gamma_3, pore_pressure_ratio_m=m_3,
    )
    results.append({
        "benchmark_id": "BM-3",
        "reference": "Skempton & DeLory (1957) — Cohesive-frictional infinite slope (c'=12 kPa, m=0.5)",
        "method": "Infinite Slope (backend/physics.py)",
        "expected_fos": round(expected_3, 4),
        "computed_fos": round(computed_3, 4),
        "abs_error": round(abs(computed_3 - expected_3), 6),
        "tolerance": 0.001,
        "passed": abs(computed_3 - expected_3) <= 0.001,
    })

    # 4. ACADS Example 1a (Donald & Giam, 1989): H=10m, 2H:1V, gamma=20 kN/m3, c'=3.0 kPa, phi'=19.6 deg -> Referee FoS = 1.00
    acads_1a = search_critical_bishop_circle(
        height_m=10.0,
        slope_ratio_h_to_v=2.0,
        unit_weight_kn_m3=20.0,
        cohesion_kpa=3.0,
        friction_angle_deg=19.6,
        n_slices=36,
    )
    expected_4 = 1.00
    computed_4 = acads_1a["bishop_simplified_min_fos"]
    results.append({
        "benchmark_id": "BM-4",
        "reference": "ACADS Example 1a (Donald & Giam, 1989; Giam & Donald, 1988) — Homogeneous 2H:1V slope, H=10m",
        "method": "Bishop Simplified Circular Search (backend/research.py)",
        "expected_fos": expected_4,
        "computed_fos": computed_4,
        "janbu_uncorrected_fos": acads_1a["janbu_uncorrected_fos_at_critical"],
        "critical_circle": acads_1a["critical_circle"],
        "abs_error": round(abs(computed_4 - expected_4), 4),
        "tolerance": 0.04,
        "passed": abs(computed_4 - expected_4) <= 0.04,
    })

    # 5. ACADS 1a Pore-Pressure Sensitivity (ru = 0.25) & Bishop >= Janbu uncorrected property
    # (Verifies coupled effective-stress reduction under pore pressure in circular slices)
    circ = acads_1a["critical_circle"]
    slices_dry = generate_homogeneous_circular_slices(
        height_m=10.0, slope_ratio_h_to_v=2.0,
        xc_m=circ["xc_m"], yc_m=circ["yc_m"], radius_m=circ["radius_m"],
        unit_weight_kn_m3=20.0, cohesion_kpa=3.0, friction_angle_deg=19.6,
        ru_pore_pressure_ratio=0.0, n_slices=36,
    )
    slices_wet = generate_homogeneous_circular_slices(
        height_m=10.0, slope_ratio_h_to_v=2.0,
        xc_m=circ["xc_m"], yc_m=circ["yc_m"], radius_m=circ["radius_m"],
        unit_weight_kn_m3=20.0, cohesion_kpa=3.0, friction_angle_deg=19.6,
        ru_pore_pressure_ratio=0.25, n_slices=36,
    )
    b_dry = bishop_simplified(slices_dry)
    b_wet = bishop_simplified(slices_wet)
    j_wet = janbu_simplified(slices_wet)
    results.append({
        "benchmark_id": "BM-5",
        "reference": "Fredlund & Krahn (1977) / Bishop (1955) — Circular slice effective-stress monotonicity & Janbu conservatism",
        "method": "Bishop Simplified vs. Uncorrected Janbu (backend/research.py)",
        "expected_fos": f"< {b_dry:.3f} (dry Bishop), Janbu_uncorrected <= Bishop",
        "computed_fos": round(b_wet, 4),
        "janbu_uncorrected_fos": round(j_wet, 4),
        "dry_bishop_fos": round(b_dry, 4),
        "passed": (b_wet < b_dry) and (j_wet <= b_wet + 0.02),
    })

    return results
