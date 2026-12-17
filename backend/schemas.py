"""Pydantic request/response contracts for TALUS REST API."""
from pydantic import BaseModel, Field, ConfigDict
from typing import Any, List, Optional, Dict


class SectorPredictRequest(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": {
        "sector_id":"S1","slope_height_m":65,"slope_angle_deg":38,"cohesion_kpa":45,
        "friction_angle_deg":34,"unit_weight_kn_m3":25,"rainfall_mm":12,"groundwater_level":8,
        "pore_pressure_kpa":35,"deformation_rate_mm_day":2.1,"displacement_mm":14,
        "recent_blasting":0,"blast_intensity":0,"equipment_load":15,"scenario_name":"Assessment"
    }})
    sector_id: str = Field(..., description="Sector identifier")
    slope_height_m: float = Field(..., ge=1.0, le=300.0)
    slope_angle_deg: float = Field(..., ge=5.0, le=85.0)
    cohesion_kpa: float = Field(..., ge=0.0, le=500.0)
    friction_angle_deg: float = Field(..., ge=1.0, le=75.0)
    unit_weight_kn_m3: float = Field(..., ge=10.0, le=40.0)
    rainfall_mm: float = Field(..., ge=0.0, le=500.0)
    groundwater_level: float = Field(..., ge=0.0, le=100.0)
    pore_pressure_kpa: float = Field(..., ge=0.0, le=1000.0)
    deformation_rate_mm_day: float = Field(..., ge=0.0, le=200.0)
    displacement_mm: float = Field(..., ge=0.0, le=2000.0)
    recent_blasting: int = Field(0, ge=0, le=1)
    blast_intensity: float = Field(0.0, ge=0.0, le=10.0)
    equipment_load: float = Field(0.0, ge=0.0, le=300.0)
    scenario_name: Optional[str] = Field("User Prediction")
    idempotency_key: Optional[str] = Field(default=None, min_length=1, max_length=128)
    telemetry_history: Optional[List[Dict[str, Any]]] = Field(default=None)
    comm_status: Optional[Dict[str, List[bool]]] = Field(default=None)


class TrustAwarePredictRequest(BaseModel):
    """Permissive raw-telemetry contract so sensor faults/missing/out-of-range readings
    are evaluated by the Sensor Trust Engine and abstention logic rather than rejected as 422."""
    sector_id: str = Field(default="S1")
    slope_height_m: Optional[float] = None
    slope_angle_deg: Optional[float] = None
    cohesion_kpa: Optional[float] = None
    friction_angle_deg: Optional[float] = None
    unit_weight_kn_m3: Optional[float] = None
    rainfall_mm: Optional[float] = None
    groundwater_level: Optional[float] = None
    pore_pressure_kpa: Optional[float] = None
    deformation_rate_mm_day: Optional[float] = None
    displacement_mm: Optional[float] = None
    recent_blasting: Optional[int] = 0
    blast_intensity: Optional[float] = 0.0
    equipment_load: Optional[float] = 0.0
    scenario_name: Optional[str] = "Trust-Aware Assessment"
    idempotency_key: Optional[str] = Field(default=None, min_length=1, max_length=128)
    telemetry_history: Optional[List[Dict[str, Any]]] = None
    comm_status: Optional[Dict[str, List[bool]]] = None


class FeatureContributor(BaseModel):
    feature: str
    value: float
    impact_score: float
    direction: str


class UncertaintyBreakdown(BaseModel):
    model_uncertainty: float
    data_uncertainty: float
    sensor_reliability_uncertainty: float
    total_uncertainty: float
    conformal_prediction_set: List[str] = Field(default_factory=list)
    conformal_alpha: float = 0.10
    conformal_quantile: float = 0.0
    fos_mean: Optional[float] = None
    fos_std: Optional[float] = None
    fos_ci_90: Optional[List[float]] = None
    p_fos_below_1: Optional[float] = None


class SectorPredictResponse(BaseModel):
    sector_id: str
    timestamp: str
    factor_of_safety: float
    physics_category: str
    physics_description: str
    ml_risk_label: str
    predicted_risk_category: Optional[str] = None
    candidate_risk_category: Optional[str] = None
    ml_risk_probability: float
    class_probabilities: Dict[str, float] = Field(default_factory=dict)
    decision_recommendation: str
    top_contributors: List[FeatureContributor]
    saved_db_id: int
    formulation: str
    disclaimer: str
    # TALUS 3.0 Trust-Aware & UQ fields
    overall_data_reliability: Optional[float] = None
    network_trust_status: Optional[str] = None
    individual_sensor_reliability: Dict[str, float] = Field(default_factory=dict)
    detected_issues: List[str] = Field(default_factory=list)
    environmental_events_detected: List[str] = Field(default_factory=list)
    prediction_confidence_level: Optional[str] = None
    prediction_sufficiently_reliable: Optional[bool] = None
    abstained: bool = False
    abstention_reasons: List[str] = Field(default_factory=list)
    uncertainty: Optional[UncertaintyBreakdown] = None
