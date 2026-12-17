export type SectorRecord = {
  sector_id: string;
  timestamp?: string | null;
  ml_risk_label?: string | null;
  physics_category?: string | null;
  factor_of_safety?: number | string | null;
  rainfall_mm?: number | string | null;
  pore_pressure_kpa?: number | string | null;
  deformation_rate_mm_day?: number | string | null;
  displacement_mm?: number | string | null;
  slope_height_m?: number | string | null;
  slope_angle_deg?: number | string | null;
  cohesion_kpa?: number | string | null;
  friction_angle_deg?: number | string | null;
  unit_weight_kn_m3?: number | string | null;
  groundwater_level?: number | string | null;
  [feature: string]: unknown;
};

export type AlertRecord = {
  id: number | string;
  sector?: string;
  sector_id?: string;
  level: number | string;
  reason?: string;
  created_at?: string;
  demo?: boolean | number;
};

export type HistoricalSectorRecord = SectorRecord & {
  id: number | string;
  ml_risk_probability?: number | string | null;
  scenario_name?: string | null;
};
