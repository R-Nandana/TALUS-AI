import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, SlidersHorizontal, Waves } from 'lucide-react';
import { api } from '../services/api';

const FAULT_MODES = [
  { id: 'normal', label: 'Normal Telemetry (Clean)' },
  { id: 'genuine_storm_creep', label: 'Genuine Coherent Storm + Creep (Env Event)' },
  { id: 'random_missing', label: 'Random Missing Sensor Readings' },
  { id: 'burst_missing', label: 'Consecutive Dropout (Burst Missing)' },
  { id: 'gaussian_noise', label: 'High-Frequency Gaussian Noise Burst' },
  { id: 'sudden_drift', label: 'Uncorroborated Piezometer Drift' },
  { id: 'stuck_sensor', label: 'Stuck Sensor (Flatline)' },
  { id: 'implausible_values', label: 'Physically Implausible Sentinel (-999)' },
  { id: 'multi_sensor_failure', label: 'Multi-Sensor Simultaneous Failure' },
];

const SENSOR_LABELS = {
  pore_pressure_kpa: 'Pore-Water Pressure (kPa)',
  deformation_rate_mm_day: 'Radar Velocity (mm/day)',
  groundwater_level: 'Groundwater Head (m)',
  rainfall_mm: 'Rainfall Gauge (mm)',
  displacement_mm: 'Surface Displacement (mm)',
};

const RISK_COLOR = {
  Low: '#22c55e',
  Moderate: '#eab308',
  High: '#f97316',
  Critical: '#ef4444',
};

function pct(value) {
  const n = Number(value);
  return Number.isFinite(n) ? `${(n * 100).toFixed(1)}%` : '—';
}

export default function TrustControlRoom({ sectorId = 'S4', sectors = [], onSelectSector }) {
  const [faultMode, setFaultMode] = useState('normal');
  const [seed, setSeed] = useState(42);
  const [simResult, setSimResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSimulation = async (sec = sectorId, mode = faultMode, runSeed = seed) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.simulateSensorFault(sec, mode, runSeed);
      setSimResult(data);
    } catch (e) {
      setError(e.message || 'Sensor trust simulation failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSimulation(sectorId, faultMode, seed);
  }, [sectorId, faultMode]);

  const tp = simResult?.trust_prediction || null;
  const uq = tp?.uncertainty || null;
  const temp = simResult?.temporal_analysis || null;
  const abstained = Boolean(tp?.abstained);
  const riskLabel = tp?.candidate_risk_category || tp?.predicted_risk_category || 'Pending';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="st-info" style={{ borderLeft: '4px solid #f59e0b', background: 'rgba(245, 158, 11, 0.12)' }}>
        <strong style={{ color: '#fbbf24' }}>
          DEMONSTRATION MODE · SIMULATED / SYNTHETIC TELEMETRY ONLY
        </strong>
        <div style={{ fontSize: '0.84rem', color: '#e2e8f0', marginTop: '4px' }}>
          Fault scenarios are controlled simulations injected onto synthetic baseline histories—not verified live mine measurements.
          TALUS 3.0 is NOT an autonomous mine-safety controller; qualified geotechnical engineer verification is mandatory for every decision.
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
            Sensor Trust, Uncertainty & Fault Simulator
          </h1>
          <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
            Inspect per-sensor reliability, uncertainty decomposition (Model / Data / Sensor), conformal prediction sets, and confidence-aware abstention.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <select
            aria-label="Target sector"
            className="st-select"
            value={sectorId}
            onChange={(e) => onSelectSector && onSelectSector(e.target.value)}
          >
            {(sectors.length ? sectors : [{ sector_id: 'S4' }]).map((s) => (
              <option key={s.sector_id} value={s.sector_id}>Sector {s.sector_id}</option>
            ))}
          </select>

          <select
            aria-label="Fault simulation condition"
            className="st-select"
            value={faultMode}
            onChange={(e) => setFaultMode(e.target.value)}
          >
            {FAULT_MODES.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>

          <button
            className="primary-btn"
            onClick={() => {
              const nextSeed = seed + 1;
              setSeed(nextSeed);
              runSimulation(sectorId, faultMode, nextSeed);
            }}
            disabled={loading}
          >
            <SlidersHorizontal size={15} /> {loading ? 'Simulating…' : 'Re-run Fault Stress'}
          </button>
        </div>
      </div>

      {error && <div className="st-error" role="alert">{error}</div>}

      {tp && (
        <>
          {/* Decision & Abstention Banner */}
          <div
            className="card"
            style={{
              border: abstained ? '1px solid #f59e0b' : `1px solid ${RISK_COLOR[riskLabel] || '#64748b'}`,
              background: abstained ? 'rgba(120, 53, 15, 0.25)' : 'rgba(24, 30, 56, 0.85)',
              padding: '18px',
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '16px', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                  {abstained ? 'Automated Decision Status' : 'Predicted Slope Risk'}
                </div>
                <div style={{ fontSize: '1.45rem', fontWeight: 800, color: abstained ? '#fbbf24' : (RISK_COLOR[riskLabel] || '#fff'), marginTop: '4px' }}>
                  {abstained ? 'ABSTAINED (SENSOR HOLD)' : riskLabel.toUpperCase()}
                </div>
                <small style={{ color: '#cbd5e1' }}>
                  {abstained ? `Candidate argmax before hold: ${riskLabel}` : `Sufficient evidence (${pct(tp.top_probability)} top prob)`}
                </small>
              </div>

              <div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Overall Sensor Reliability</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 800, color: (tp?.overall_data_reliability ?? 0) >= 0.75 ? '#34d399' : '#fbbf24', marginTop: '4px' }}>
                  {pct(tp?.overall_data_reliability)}
                </div>
                <small style={{ color: '#cbd5e1' }}>Network status: {tp?.network_trust_status || '—'}</small>
              </div>

              <div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Conformal Prediction Set</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#e2e8f0', marginTop: '6px' }}>
                  {Array.isArray(uq?.conformal_prediction_set) && uq.conformal_prediction_set.length
                    ? `{ ${uq.conformal_prediction_set.join(', ')} }`
                    : '—'}
                </div>
                <small style={{ color: '#94a3b8' }}>Confidence tier: {tp.prediction_confidence_level || '—'}</small>
              </div>

              <div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Temporal Early Warning</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: temp?.early_warning_level === 'SENSOR_HOLD' ? '#fbbf24' : '#38bdf8', marginTop: '6px' }}>
                  {temp?.early_warning_level || '—'}
                </div>
                <small style={{ color: '#94a3b8' }}>Latest cleaned FoS: {temp?.latest_fos ?? tp.factor_of_safety ?? '—'}</small>
              </div>
            </div>

            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.1)', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              {abstained ? <ShieldAlert size={18} color="#fbbf24" /> : <CheckCircle2 size={18} color="#34d399" />}
              <div style={{ fontSize: '0.88rem', color: '#f1f5f9' }}>
                <strong>Recommended Next Action:</strong> {tp.recommended_action}
                {tp.abstention_reasons?.length > 0 && (
                  <div style={{ color: '#fcd34d', marginTop: '4px', fontSize: '0.82rem' }}>
                    Abstention triggers: {tp.abstention_reasons.join(' | ')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3-Column Diagnostics */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
            {/* Individual Sensor Reliabilities */}
            <div className="card" style={{ padding: '16px' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '1rem' }}>Individual Sensor Reliability</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {Object.entries(SENSOR_LABELS).map(([key, label]) => {
                  const score = Number(tp?.individual_sensor_reliability?.[key] ?? 0);
                  const barColor = score >= 0.75 ? '#22c55e' : score >= 0.45 ? '#f59e0b' : '#ef4444';
                  return (
                    <div key={key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '4px' }}>
                        <span>{label}</span>
                        <strong style={{ color: barColor }}>{(score * 100).toFixed(0)}%</strong>
                      </div>
                      <div style={{ height: '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.max(2, Math.min(100, score * 100))}%`, height: '100%', background: barColor }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Tri-Source Uncertainty Decomposition */}
            <div className="card" style={{ padding: '16px' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '1rem' }}>Uncertainty Decomposition</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  ['Model (Epistemic) Uncertainty', uq?.model_uncertainty, '#818cf8'],
                  ['Data (Aleatoric) Uncertainty', uq?.data_uncertainty, '#38bdf8'],
                  ['Sensor Reliability Uncertainty', uq?.sensor_reliability_uncertainty, '#f59e0b'],
                  ['Combined Total Uncertainty', uq?.total_uncertainty, '#f43f5e'],
                ].map(([label, val, col]) => {
                  const num = Number(val ?? 0);
                  return (
                    <div key={String(label)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '4px' }}>
                        <span>{label}</span>
                        <strong style={{ color: String(col) }}>{(num * 100).toFixed(1)}%</strong>
                      </div>
                      <div style={{ height: '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.max(2, Math.min(100, num * 100))}%`, height: '100%', background: String(col) }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ marginTop: '12px', fontSize: '0.8rem', color: '#94a3b8' }}>
                Propagated FoS CI (90%):{' '}
                <strong style={{ color: '#e2e8f0' }}>
                  {Array.isArray(uq?.fos_ci_90) ? `[${uq.fos_ci_90[0]}, ${uq.fos_ci_90[1]}]` : '—'}
                </strong>{' '}
                · P(FoS &lt; 1): <strong style={{ color: '#fbbf24' }}>{pct(uq?.p_fos_below_1)}</strong>
              </div>
            </div>

            {/* Class Probabilities & Drivers */}
            <div className="card" style={{ padding: '16px' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '1rem' }}>Class Probabilities & Drivers</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {Object.entries(tp.class_probabilities || {}).map(([cls, p]) => (
                  <div key={cls} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                    <span style={{ width: '74px', color: RISK_COLOR[cls] || '#cbd5e1', fontWeight: 600 }}>{cls}</span>
                    <div style={{ flex: 1, height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, Number(p) * 100)}%`, height: '100%', background: RISK_COLOR[cls] || '#38bdf8' }} />
                    </div>
                    <strong style={{ width: '48px', textAlign: 'right' }}>{(Number(p) * 100).toFixed(1)}%</strong>
                  </div>
                ))}
              </div>
              {Array.isArray(tp.important_contributing_features) && tp.important_contributing_features.length > 0 && (
                <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: '6px' }}>TOP SENSITIVITY DRIVERS</div>
                  {tp.important_contributing_features.slice(0, 4).map((cf, i) => (
                    <div key={i} style={{ fontSize: '0.8rem', color: '#cbd5e1', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{cf.feature} ({cf.value})</span>
                      <strong>{Number(cf.impact_score) >= 0 ? '+' : ''}{cf.impact_score}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Detected Sensor Faults vs Environmental Corroboration */}
          <div className="card" style={{ padding: '16px' }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Waves size={17} /> Detected Instrumentation Issues vs. Coherent Environmental Signals
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', fontSize: '0.85rem' }}>
              <div>
                <div style={{ color: '#f87171', fontWeight: 700, marginBottom: '6px' }}>
                  Detected Faults ({tp?.detected_issues?.length || 0})
                </div>
                {tp?.detected_issues?.length ? (
                  <ul style={{ margin: 0, paddingLeft: '18px', color: '#fecaca' }}>
                    {tp.detected_issues.map((iss, idx) => <li key={idx}>{iss}</li>)}
                  </ul>
                ) : (
                  <div style={{ color: '#86efac' }}>No instrumentation faults detected in current telemetry window.</div>
                )}
              </div>
              <div>
                <div style={{ color: '#38bdf8', fontWeight: 700, marginBottom: '6px' }}>
                  Corroborated Environmental Transitions ({tp?.environmental_events_detected?.length || 0})
                </div>
                {tp?.environmental_events_detected?.length ? (
                  <ul style={{ margin: 0, paddingLeft: '18px', color: '#bae6fd' }}>
                    {tp.environmental_events_detected.map((ev, idx) => <li key={idx}>{ev}</li>)}
                  </ul>
                ) : (
                  <div style={{ color: '#94a3b8' }}>No multi-sensor storm or tertiary creep pulse active in window.</div>
                )}
              </div>
            </div>
            {temp?.rationale && (
              <div style={{ marginTop: '12px', fontSize: '0.82rem', color: '#cbd5e1' }}>
                <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                <strong>Temporal Assessment:</strong> {temp.rationale}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
