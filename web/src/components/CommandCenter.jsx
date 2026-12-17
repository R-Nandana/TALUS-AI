import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowUpRight, Gauge, Mountain, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

const RISK_LEVELS = ['Low', 'Moderate', 'High', 'Critical'];
const RISK_COLORS = {
  Low: '#22c55e',
  Moderate: '#eab308',
  High: '#f97316',
  Critical: '#ef4444',
};

function validNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function riskName(sector) {
  return RISK_LEVELS.find((level) => level.toLowerCase() === String(sector.ml_risk_label || '').toLowerCase()) || 'Unknown';
}

function formatTime(value) {
  if (!value) return 'Timestamp unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function CommandCenter({ alertsReady = false, sectors = [], activeAlerts = [], onNavigateToSector }) {
  const [modelInfo, setModelInfo] = useState(null);
  const [modelError, setModelError] = useState('');

  useEffect(() => {
    let active = true;
    api.getModelInfo()
      .then((data) => {
        if (active) setModelInfo(data);
      })
      .catch((error) => {
        if (active) setModelError(error.message);
      });
    return () => { active = false; };
  }, []);

  const orderedSectors = useMemo(
    () => [...sectors].sort((a, b) => String(a.sector_id).localeCompare(String(b.sector_id), undefined, { numeric: true })),
    [sectors]
  );
  const counts = RISK_LEVELS.reduce((result, level) => {
    result[level] = sectors.filter((sector) => riskName(sector) === level).length;
    return result;
  }, {});
  const fosValues = sectors.map((sector) => validNumber(sector.factor_of_safety)).filter((value) => value !== null);
  const averageFos = fosValues.length ? fosValues.reduce((sum, value) => sum + value, 0) / fosValues.length : null;
  const latestRecord = sectors
    .map((sector) => sector.timestamp)
    .filter(Boolean)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
  const riskTotal = RISK_LEVELS.reduce((sum, level) => sum + counts[level], 0);
  const prioritySectors = [...sectors]
    .sort((a, b) => (validNumber(a.factor_of_safety) ?? Infinity) - (validNumber(b.factor_of_safety) ?? Infinity))
    .slice(0, 5);
  const performance = modelInfo?.performance || {};

  return (
    <div className="command-page">
      <section className="command-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> HISTORICAL · SYNTHETIC DEMONSTRATION</div>
          <h1>Mine intelligence</h1>
          <p>Current sector conditions and model context from the TALUS backend.</p>
        </div>
        <div className="command-date"><Activity size={15} /> Latest stored record <strong>{formatTime(latestRecord)}</strong></div>
      </section>

      <section className="command-metrics" aria-label="Mine overview metrics">
        <Metric icon={Mountain} label="Sectors" value={sectors.length || '—'} detail="Backend overview" />
        <Metric icon={Gauge} label="Mean Factor of Safety" value={averageFos === null ? '—' : averageFos.toFixed(2)} detail={fosValues.length ? `${fosValues.length} reported values` : 'No values available'} />
        <Metric icon={ShieldCheck} label="Low risk" value={riskTotal ? counts.Low : '—'} color={RISK_COLORS.Low} detail="Model classification" />
        <Metric icon={Activity} label="Moderate risk" value={riskTotal ? counts.Moderate : '—'} color={RISK_COLORS.Moderate} detail="Model classification" />
        <Metric icon={AlertTriangle} label="High / Critical" value={riskTotal ? counts.High + counts.Critical : '—'} color={RISK_COLORS.Critical} detail={riskTotal ? `${counts.High} high · ${counts.Critical} critical` : 'No classifications'} />
        <Metric icon={AlertTriangle} label="Active alerts" value={alertsReady ? activeAlerts.length : '—'} color={activeAlerts.length ? RISK_COLORS.High : RISK_COLORS.Low} detail="Persisted backend alerts" />
      </section>

      <section className="command-model-strip">
        <div className="model-icon"><ShieldCheck size={18} /></div>
        <div className="model-summary">
          <span className="command-label">Serving model</span>
          <strong>{modelInfo?.selected_model || (modelError ? 'Model details unavailable' : 'Loading model metadata…')}</strong>
          <small>{modelInfo?.selection_metric || 'Selection metric unavailable'}</small>
        </div>
        <div className="model-stat"><span>Held-out accuracy</span><strong>{validNumber(performance.accuracy) === null ? '—' : `${(Number(performance.accuracy) * 100).toFixed(2)}%`}</strong></div>
        <div className="model-stat"><span>Macro F1</span><strong>{validNumber(performance.macro_f1 ?? performance.f1_score) === null ? '—' : `${(Number(performance.macro_f1 ?? performance.f1_score) * 100).toFixed(2)}%`}</strong></div>
        <div className="model-stat"><span>Macro OVR ROC-AUC</span><strong>{validNumber(performance.roc_auc) === null ? '—' : `${(Number(performance.roc_auc) * 100).toFixed(2)}%`}</strong></div>
        <div className="model-limit">Offline evaluation on synthetic data; not evidence of real mine-site reliability.</div>
      </section>

      <section className="command-grid">
        <article className="command-card mine-map-card">
          <div className="command-card-heading">
            <div><span className="command-label">SECTOR OVERVIEW</span><h2>Schematic mine view</h2></div>
            <span className="schematic-tag"><span className="status-dot" /> Not surveyed</span>
          </div>
          <div className="mine-map">
            <div className="map-grid" />
            <div className="mine-contour contour-outer" />
            <div className="mine-contour contour-middle" />
            <div className="mine-contour contour-inner" />
            <div className="mine-core"><Mountain size={21} /><span>OPEN PIT</span></div>
            {orderedSectors.map((sector, index) => {
              const angle = (index / Math.max(orderedSectors.length, 1)) * Math.PI * 2 - Math.PI / 2;
              const color = RISK_COLORS[riskName(sector)] || '#94a3b8';
              return (
                <button
                  key={sector.sector_id}
                  className="mine-sector-pin"
                  style={{ left: `${50 + Math.cos(angle) * 39}%`, top: `${50 + Math.sin(angle) * 39}%`, '--risk-color': color }}
                  onClick={() => onNavigateToSector?.(sector.sector_id)}
                  aria-label={`Open ${sector.sector_id}, ${riskName(sector)} risk`}
                  title={`${sector.sector_id} · ${riskName(sector)} risk`}
                >
                  {sector.sector_id}
                </button>
              );
            })}
          </div>
          <div className="map-legend">{RISK_LEVELS.map((level) => <span key={level}><i style={{ background: RISK_COLORS[level] }} />{level}</span>)}</div>
          <p className="map-disclaimer">Procedural schematic for sector orientation only; it does not represent surveyed terrain or geographic coordinates.</p>
        </article>

        <article className="command-card distribution-card">
          <div className="command-card-heading">
            <div><span className="command-label">CLASSIFICATION</span><h2>Risk distribution</h2></div>
            <span className="small-muted">{riskTotal ? riskTotal + ' classified' : 'No classifications'}</span>
          </div>
          {RISK_LEVELS.map((level) => {
            const percentage = riskTotal ? (counts[level] / riskTotal) * 100 : 0;
            return (
              <div className="risk-distribution-row" key={level}>
                <div className="risk-distribution-label"><span><i style={{ background: RISK_COLORS[level] }} />{level}</span><strong>{riskTotal ? counts[level] : '—'}</strong></div>
                <div className="risk-track"><span style={{ width: `${percentage}%`, background: RISK_COLORS[level] }} /></div>
              </div>
            );
          })}
          <div className="distribution-note">Counts reflect the latest classification available for each sector in the backend overview.</div>
        </article>
      </section>

      <section className="command-grid lower-grid">
        <article className="command-card sector-table-card">
          <div className="command-card-heading">
            <div><span className="command-label">SECTOR CONDITIONS</span><h2>Latest available readings</h2></div>
            <span className="small-muted">{sectors.length} sectors</span>
          </div>
          <div className="sector-table-wrap">
            <table className="sector-table">
              <thead><tr><th>Sector</th><th>Risk</th><th>FoS</th><th>Rainfall</th><th>Pore pressure</th><th>Deformation</th><th /></tr></thead>
              <tbody>
                {orderedSectors.map((sector) => {
                  const risk = riskName(sector);
                  return (
                    <tr key={sector.sector_id}>
                      <td><strong>{sector.sector_id}</strong><small>{formatTime(sector.timestamp)}</small></td>
                      <td><span className="risk-pill" style={{ '--risk-color': RISK_COLORS[risk] || '#94a3b8' }}>{risk}</span></td>
                      <td>{validNumber(sector.factor_of_safety)?.toFixed(2) ?? '—'}</td>
                      <td>{validNumber(sector.rainfall_mm) === null ? '—' : `${Number(sector.rainfall_mm).toFixed(1)} mm`}</td>
                      <td>{validNumber(sector.pore_pressure_kpa) === null ? '—' : `${Number(sector.pore_pressure_kpa).toFixed(1)} kPa`}</td>
                      <td>{validNumber(sector.deformation_rate_mm_day) === null ? '—' : `${Number(sector.deformation_rate_mm_day).toFixed(2)} mm/day`}</td>
                      <td><button className="sector-open-btn" onClick={() => onNavigateToSector?.(sector.sector_id)} aria-label={`Analyze ${sector.sector_id}`}><ArrowUpRight size={15} /></button></td>
                    </tr>
                  );
                })}
                {!sectors.length && <tr><td colSpan="7" className="empty-table">No sector records returned by the backend.</td></tr>}
              </tbody>
            </table>
          </div>
        </article>

        <div className="command-side-stack">
          <article className="command-card priority-card">
            <div className="command-card-heading"><div><span className="command-label">REVIEW QUEUE</span><h2>Lowest reported FoS</h2></div></div>
            {prioritySectors.map((sector) => (
              <button className="priority-row" key={sector.sector_id} onClick={() => onNavigateToSector?.(sector.sector_id)}>
                <span className="priority-sector"><i style={{ background: RISK_COLORS[riskName(sector)] || '#94a3b8' }} />{sector.sector_id}</span>
                <span>{riskName(sector)}</span>
                <strong>{validNumber(sector.factor_of_safety)?.toFixed(2) ?? '—'}</strong>
                <ArrowUpRight size={14} />
              </button>
            ))}
            {!prioritySectors.length && <p className="no-records">No sector records available.</p>}
            <p className="human-review-note">Screening order only—not an operational instruction. Qualified engineering review is required.</p>
          </article>

          <article className="command-card alerts-card">
            <div className="command-card-heading"><div><span className="command-label">ALERT CENTRE</span><h2>Active alerts</h2></div><strong className="alert-count">{alertsReady ? activeAlerts.length : '—'}</strong></div>
            {alertsReady && activeAlerts.slice(0, 4).map((alert) => (
              <div className="alert-row" key={alert.id}>
                <span className="alert-level">L{alert.level}</span>
                <div><strong>{alert.sector || alert.sector_id || 'Sector unavailable'}</strong><p>{alert.reason}</p><small>{formatTime(alert.created_at)}</small></div>
              </div>
            ))}
            {!alertsReady && <p className="no-records">Alert data unavailable.</p>}
            {alertsReady && !activeAlerts.length && <p className="no-records">No active alerts returned by the backend.</p>}
          </article>
        </div>
      </section>
    </div>
  );
}

function Metric({ icon: Icon, label, value, color, detail }) {
  return (
    <article className="command-metric">
      <div className="metric-topline"><span>{label}</span><Icon size={16} style={{ color: color || '#7dd3fc' }} /></div>
      <strong style={{ color: color || undefined }}>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}
