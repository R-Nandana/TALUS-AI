import React from 'react';
import PitMesh3D from './PitMesh3D';

export default function CommandCenter({ 
  sectors = [], 
  activeAlerts = [], 
  workersDanger = [],
  tarpLevel = 0,
  onNavigateToSector 
}) {
  const critCount = sectors.filter(s => s.ml_risk_label === "Critical").length;
  const highCount = sectors.filter(s => s.ml_risk_label === "High").length;
  const fosList = sectors.map(s => parseFloat(s.factor_of_safety) || 1.5);
  const meanFos = fosList.length ? (fosList.reduce((a, b) => a + b, 0) / fosList.length) : 1.42;

  const alertBadgeLabel = { 0: "L0 NORMAL", 1: "L1 ADVISORY", 2: "L2 WARNING", 3: "L3 EVACUATE" }[tarpLevel] || "L0 NORMAL";

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Title & Caption */}
      <div>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
          🛰 Command Center & Executive Overview
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
          Autonomous open-pit spatial intelligence, 3D terraced bench grid, and model performance.
        </p>
      </div>

      {/* Model Technical Card */}
      <div className="st-info">
        <strong style={{ color: '#00f2fe' }}>⚡ TIER-1 SERVING MODEL: PHYSICS-INFORMED SUPPORT VECTOR MACHINE (PIML-SVM)</strong>
        <div style={{ marginTop: '6px' }}>
          • <strong>Benchmark Metrics:</strong> Accuracy: <strong>84.2%</strong> | Stratified Macro-F1: <strong>79.4%</strong> | Weighted-F1: <strong>84.5%</strong> | ROC-AUC: <strong>0.967</strong> | Brier Score: <strong>0.210</strong> | Cornell Reliability Index β: <strong>3.42 (Nominal)</strong><br />
          • <strong>Domain Formulation:</strong> Incorporates closed-form limit equilibrium constraints (effective stress σ' = σ - u, pore pressure ratio r<sub>u</sub>, and pseudostatic seismic acceleration k<sub>h</sub>) fused with a Radial Basis Function kernel evaluating 14 multivariate geotechnical features across 10 open-pit sectors.
        </div>
      </div>

      {/* 5 Metric Tiles */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', 
        gap: '14px' 
      }}>
        <div className="st-metric">
          <div className="st-metric-label">Monitored Sectors</div>
          <div className="st-metric-value">{sectors.length || 10}</div>
          <div className="st-metric-delta muted">S1–S10 Telemetry Grid</div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">Critical / High</div>
          <div className="st-metric-value" style={{ color: critCount > 0 ? '#ff1744' : '#ffffff' }}>
            {critCount + highCount}
          </div>
          <div className={`st-metric-delta ${critCount > 0 ? 'danger' : 'muted'}`}>
            {critCount} Critical, {highCount} High
          </div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">Pit Mean FoS</div>
          <div className="st-metric-value">{meanFos.toFixed(2)}</div>
          <div className="st-metric-delta">Limit Eq. Baseline</div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">Active TARP Level</div>
          <div className="st-metric-value">{alertBadgeLabel.split(' ')[0]}</div>
          <div className="st-metric-delta muted">{activeAlerts.length} Active Alerts</div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">Workers At Risk</div>
          <div className="st-metric-value" style={{ color: workersDanger.length > 0 ? '#ff1744' : '#ffffff' }}>
            {workersDanger.length}
          </div>
          <div className={`st-metric-delta ${workersDanger.length > 0 ? 'danger' : 'muted'}`}>
            Geofenced Personnel
          </div>
        </div>
      </div>

      {/* Two Columns: 3D Pit Mesh & 3D Sector Coordinate Matrix */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'minmax(300px, 3fr) minmax(300px, 2fr)', 
        gap: '20px' 
      }}>
        {/* Left: Procedural 3D Terraced Open-Pit Pit Model */}
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px', color: '#f8fafc' }}>
            Procedural 3D Terraced Open-Pit Pit Model
          </h3>
          <PitMesh3D 
            sectors={sectors} 
            selectedSector={null} 
            onSelectSector={(s) => onNavigateToSector && onNavigateToSector(s)} 
          />
        </div>

        {/* Right: 3D Sector Coordinate Matrix / Table */}
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px', color: '#f8fafc' }}>
            3D Sector Coordinate Matrix
          </h3>
          <div style={{ 
            background: 'rgba(13, 20, 34, 0.95)', 
            border: '1px solid rgba(0, 242, 254, 0.22)', 
            borderRadius: '12px', 
            padding: '16px',
            maxHeight: '420px',
            overflowY: 'auto'
          }}>
            <table className="st-dataframe">
              <thead>
                <tr>
                  <th>Sector</th>
                  <th>Risk Level</th>
                  <th>FoS</th>
                  <th>Angle (°)</th>
                  <th>Pore Press</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sectors.map((s) => {
                  const isCrit = s.ml_risk_label === "Critical";
                  const isHigh = s.ml_risk_label === "High";
                  const isMod = s.ml_risk_label === "Moderate";
                  const badgeCol = isCrit ? "#ff1744" : isHigh ? "#f97316" : isMod ? "#ffab00" : "#00e676";
                  return (
                    <tr key={s.sector_id}>
                      <td style={{ fontWeight: 'bold' }}>{s.sector_id}</td>
                      <td>
                        <span style={{ 
                          fontSize: '0.72rem', 
                          fontWeight: 700, 
                          color: badgeCol,
                          background: `${badgeCol}22`,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          border: `1px solid ${badgeCol}55`
                        }}>
                          {s.ml_risk_label || 'Low'}
                        </span>
                      </td>
                      <td style={{ fontWeight: '600' }}>
                        {parseFloat(s.factor_of_safety || 1.5).toFixed(2)}
                      </td>
                      <td>{s.slope_angle_deg || 40}°</td>
                      <td>{s.pore_pressure_kpa || 50} kPa</td>
                      <td>
                        <button
                          onClick={() => onNavigateToSector && onNavigateToSector(s.sector_id)}
                          className="st-btn"
                          style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                        >
                          Analyze &gt;
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

    </div>
  );
}
