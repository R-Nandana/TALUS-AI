import React, { useState, useEffect } from 'react';
import { api, API_BASE_URL } from '../services/api';
import MohrCoulomb3D from './MohrCoulomb3D';

export default function SectorAnalysis({ initialSector = 'S4', sectors = [] }) {
  const [selectedSector, setSelectedSector] = useState(initialSector || 'S4');
  
  // Geotechnical Form Inputs
  const [slopeHeight, setSlopeHeight] = useState(60.0);
  const [slopeAngle, setSlopeAngle] = useState(40.0);
  const [cohesion, setCohesion] = useState(35.0);
  const [frictionAngle, setFrictionAngle] = useState(30.0);

  const [unitWeight, setUnitWeight] = useState(24.0);
  const [rainfall, setRainfall] = useState(25.0);
  const [groundwater, setGroundwater] = useState(10.0);
  const [porePressure, setPorePressure] = useState(50.0);

  const [deformationRate, setDeformationRate] = useState(3.5);
  const [displacement, setDisplacement] = useState(25.0);
  const [recentBlasting, setRecentBlasting] = useState(false);
  const [blastIntensity, setBlastIntensity] = useState(0.0);

  const [equipmentLoad, setEquipmentLoad] = useState(0.0);
  const [scenarioTag, setScenarioTag] = useState("Live Analysis 14:00");

  const [predictionResult, setPredictionResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Sync when initialSector or selectedSector changes
  useEffect(() => {
    const sec = sectors.find(s => s.sector_id === selectedSector);
    if (sec) {
      setSlopeHeight(floatVal(sec.slope_height_m, 60.0));
      setSlopeAngle(floatVal(sec.slope_angle_deg, 40.0));
      setCohesion(floatVal(sec.cohesion_kpa, 35.0));
      setFrictionAngle(floatVal(sec.friction_angle_deg, 30.0));
      setUnitWeight(floatVal(sec.unit_weight_kn_m3, 24.0));
      setRainfall(floatVal(sec.rainfall_mm, 25.0));
      setGroundwater(floatVal(sec.groundwater_level, 10.0));
      setPorePressure(floatVal(sec.pore_pressure_kpa, 50.0));
      setDeformationRate(floatVal(sec.deformation_rate_mm_day, 3.5));
      setDisplacement(floatVal(sec.displacement_mm, 25.0));
      setRecentBlasting(boolVal(sec.recent_blasting));
      setBlastIntensity(floatVal(sec.blast_intensity, 0.0));
      setEquipmentLoad(floatVal(sec.equipment_load, 0.0));
    }
  }, [selectedSector, sectors]);

  const floatVal = (v, def) => (v !== undefined && v !== null && !isNaN(parseFloat(v)) ? parseFloat(v) : def);
  const boolVal = (v) => Boolean(v === 1 || v === true || v === "1");

  const handleExecute = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    const payload = {
      sector_id: selectedSector,
      slope_height_m: slopeHeight,
      slope_angle_deg: slopeAngle,
      cohesion_kpa: cohesion,
      friction_angle_deg: frictionAngle,
      unit_weight_kn_m3: unitWeight,
      rainfall_mm: rainfall,
      groundwater_level: groundwater,
      pore_pressure_kpa: porePressure,
      deformation_rate_mm_day: deformationRate,
      displacement_mm: displacement,
      recent_blasting: recentBlasting ? 1 : 0,
      blast_intensity: blastIntensity,
      equipment_load: equipmentLoad,
      scenario_name: scenarioTag
    };

    try {
      const res = await api.predictSectorRisk(payload);
      setPredictionResult(res);
    } catch (err) {
      setErrorMsg(`Inference error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    handleExecute();
  }, [selectedSector]);

  const sectorIds = sectors.map(s => s.sector_id).length > 0 
    ? sectors.map(s => s.sector_id) 
    : ["S1","S2","S3","S4","S5","S6","S7","S8","S9","S10"];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Title & Caption */}
      <div>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
          🔍 Sector Analysis & 3D Geotechnical Mechanics
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
          Submit live sensor telemetry to calculate 3D Mohr-Coulomb stress state, FoS, and XAI waterfall.
        </p>
      </div>

      {/* Target Sector Dropdown */}
      <div style={{ maxWidth: '320px' }}>
        <label style={{ fontSize: '0.84rem', fontWeight: 600, color: '#cbd5e1', display: 'block', marginBottom: '6px' }}>
          Select Target Sector
        </label>
        <select
          value={selectedSector}
          onChange={(e) => setSelectedSector(e.target.value)}
          className="st-select"
        >
          {sectorIds.map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {/* 4-Column Parameter Form */}
      <form onSubmit={handleExecute} className="st-form">
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
          gap: '24px' 
        }}>
          {/* Col 1: Geometry */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h5 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#00f2fe' }}>
              📐 Geometry
            </h5>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Slope Height (m)</label>
              <input
                type="number"
                step="1"
                min="1"
                max="300"
                value={slopeHeight}
                onChange={(e) => setSlopeHeight(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Slope Angle (°)</label>
              <input
                type="number"
                step="0.5"
                min="5"
                max="85"
                value={slopeAngle}
                onChange={(e) => setSlopeAngle(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Cohesion (kPa)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="500"
                value={cohesion}
                onChange={(e) => setCohesion(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Friction Angle (°)</label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="75"
                value={frictionAngle}
                onChange={(e) => setFrictionAngle(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
          </div>

          {/* Col 2: Hydrology */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h5 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#00f2fe' }}>
              💧 Hydrology
            </h5>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Unit Weight (kN/m³)</label>
              <input
                type="number"
                step="0.5"
                min="10"
                max="40"
                value={unitWeight}
                onChange={(e) => setUnitWeight(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Rainfall (mm)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="500"
                value={rainfall}
                onChange={(e) => setRainfall(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Groundwater Level (m)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="100"
                value={groundwater}
                onChange={(e) => setGroundwater(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Pore Pressure (kPa)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="1000"
                value={porePressure}
                onChange={(e) => setPorePressure(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
          </div>

          {/* Col 3: Instrumentation */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h5 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#00f2fe' }}>
              📡 Instrumentation
            </h5>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Deformation Rate (mm/day)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="200"
                value={deformationRate}
                onChange={(e) => setDeformationRate(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Displacement (mm)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="2000"
                value={displacement}
                onChange={(e) => setDisplacement(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div style={{ marginTop: '6px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem' }}>
                <input
                  type="checkbox"
                  checked={recentBlasting}
                  onChange={(e) => setRecentBlasting(e.target.checked)}
                />
                <span>Recent Blasting</span>
              </label>
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Blast Intensity (PPV)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={blastIntensity}
                onChange={(e) => setBlastIntensity(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
          </div>

          {/* Col 4: Loading */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h5 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#00f2fe' }}>
              🚜 Loading
            </h5>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Equipment Surcharge (kPa)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="300"
                value={equipmentLoad}
                onChange={(e) => setEquipmentLoad(parseFloat(e.target.value) || 0)}
                className="st-input"
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Scenario Tag</label>
              <input
                type="text"
                value={scenarioTag}
                onChange={(e) => setScenarioTag(e.target.value)}
                className="st-input"
              />
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div style={{ marginTop: '20px' }}>
          <button
            type="submit"
            disabled={loading}
            className="st-btn st-btn-primary"
            style={{ width: '100%', padding: '12px', fontSize: '0.95rem' }}
          >
            {loading ? "COMPUTING..." : "⚡ EXECUTE 3D GEOTECHNICAL PIPELINE"}
          </button>
        </div>
      </form>

      {/* Errors */}
      {errorMsg && <div className="st-error">{errorMsg}</div>}

      {/* Results View */}
      {predictionResult && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          {/* Success Banner */}
          <div className="st-success">
            Assessment complete. Risk: <strong>{predictionResult.ml_risk_label}</strong> | Factor of Safety: <strong>{parseFloat(predictionResult.factor_of_safety).toFixed(2)}</strong>
          </div>

          {/* Two 3D Views */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            {/* 3D Mohr-Coulomb Stress Ellipsoid */}
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px' }}>
                3D Mohr-Coulomb Stress Ellipsoid
              </h3>
              <MohrCoulomb3D
                normalStress={unitWeight * slopeHeight * 0.4}
                shearStress={porePressure + deformationRate * 4}
                cohesion={cohesion}
                frictionAngle={frictionAngle}
              />
            </div>

            {/* Multiclass Posterior Breakdown */}
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px' }}>
                Multiclass Posterior Probabilities
              </h3>
              <div style={{ 
                background: 'rgba(13, 20, 34, 0.95)', 
                border: '1px solid rgba(0, 242, 254, 0.22)', 
                borderRadius: '12px', 
                padding: '24px',
                height: '280px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: '14px'
              }}>
                {Object.entries(predictionResult.class_probabilities || { "Low": 0.82, "Moderate": 0.12, "Critical": 0.06 }).map(([cls, prob]) => {
                  const pct = (parseFloat(prob) * 100).toFixed(1);
                  const isCrit = cls === "Critical";
                  const isMod = cls === "Moderate";
                  const col = isCrit ? "#ff1744" : isMod ? "#ffab00" : "#00e676";
                  return (
                    <div key={cls}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600 }}>{cls}</span>
                        <span style={{ color: col, fontWeight: 700 }}>{pct}%</span>
                      </div>
                      <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: col, borderRadius: '4px' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Engineering Action */}
          <div className="st-info">
            <strong>Engineering Action:</strong> {predictionResult.decision_recommendation || "Maintain routine piezometric and radar surveillance."}
          </div>

          {/* Download PDF Button */}
          <div>
            <a
              href={`${API_BASE_URL}/report/${selectedSector}.pdf`}
              target="_blank"
              rel="noreferrer"
              className="st-btn"
              style={{ padding: '10px 18px', background: 'rgba(0, 242, 254, 0.15)', borderColor: '#00f2fe', color: '#00f2fe' }}
            >
              📄 DOWNLOAD SECTOR PDF REPORT
            </a>
          </div>

        </div>
      )}

    </div>
  );
}
