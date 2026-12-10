import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Activity, AlertCircle, ArrowDownRight, ChevronDown, Clock3, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import type { HistoricalSectorRecord, SectorRecord } from '../types';

const RISK_COLORS: Record<string, string> = {
  Low: '#3d9b72',
  Moderate: '#c69a37',
  High: '#ce7445',
  Critical: '#c6534c',
};

function riskOf(value?: string | null) {
  return Object.keys(RISK_COLORS).find((risk) => risk.toLowerCase() === String(value || '').toLowerCase()) || 'Unknown';
}

function valueFor(value: unknown, unit: string, digits = 1) {
  if (value === null || value === undefined || value === '') return '—';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed.toFixed(digits)} ${unit}` : '—';
}

function displayTime(value?: string | null) {
  if (!value) return 'Timestamp unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

type Props = {
  sectorId: string;
  sectors: SectorRecord[];
  onSelectSector: (sectorId: string) => void;
};

export default function SectorIntelligence({ sectorId, sectors, onSelectSector }: Props) {
  const [history, setHistory] = useState<HistoricalSectorRecord[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [loading, setLoading] = useState(false);
  const [modelName, setModelName] = useState('');
  const sector = sectors.find((item) => item.sector_id === sectorId);
  const risk = riskOf(sector?.ml_risk_label);

  const loadData = async () => {
    setLoading(true);
    setHistoryError('');
    try {
      const result = await api.getSectorHistory(sectorId, 60);
      setHistory(Array.isArray(result.history) ? result.history : []);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Could not load stored sector history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    api.getModelInfo()
      .then((result) => setModelName(result.selected_model || ''))
      .catch(() => setModelName(''));
  }, [sectorId]);

  const historyPoints = useMemo(() => {
    const values = history.map((record) => Number(record.factor_of_safety)).filter(Number.isFinite);
    if (!values.length) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    return history.map((record, index) => ({
      record,
      x: history.length === 1 ? 50 : 18 + (index / (history.length - 1)) * 564,
      y: 152 - (((Number(record.factor_of_safety) - min) / range) * 116),
    }));
  }, [history]);

  const latestHistory = history[history.length - 1];
  const fields: Array<[string, keyof SectorRecord, string, number]> = [
    ['Slope height', 'slope_height_m', 'm', 1],
    ['Slope angle', 'slope_angle_deg', '°', 1],
    ['Cohesion', 'cohesion_kpa', 'kPa', 1],
    ['Friction angle', 'friction_angle_deg', '°', 1],
    ['Unit weight', 'unit_weight_kn_m3', 'kN/m³', 1],
    ['Rainfall', 'rainfall_mm', 'mm', 1],
    ['Groundwater level', 'groundwater_level', 'm', 1],
    ['Pore pressure', 'pore_pressure_kpa', 'kPa', 1],
    ['Deformation rate', 'deformation_rate_mm_day', 'mm/day', 2],
    ['Displacement', 'displacement_mm', 'mm', 1],
  ];

  return (
    <div className="sector-intelligence-page">
      <header className="sector-intel-heading">
        <div>
          <div className="sector-intel-kicker"><ShieldCheck size={14} /> GEOTECHNICAL REVIEW WORKSPACE</div>
          <h1>Sector intelligence</h1>
          <p>Backend-reported conditions, physics classification, model assessment, and saved prediction history.</p>
        </div>
        <label className="sector-picker">SECTOR
          <span><select value={sectorId} onChange={(event) => onSelectSector(event.target.value)}>{sectors.map((item) => <option key={item.sector_id} value={item.sector_id}>{item.sector_id}</option>)}</select><ChevronDown size={14} /></span>
        </label>
      </header>

      <div className="sector-data-notice"><span>HISTORICAL / SYNTHETIC RECORD</span><span>Latest overview timestamp: <strong>{displayTime(sector?.timestamp)}</strong></span></div>

      {!sector && <div className="sector-empty-state"><AlertCircle size={18} />No overview record is currently available for {sectorId}.</div>}

      {sector && (
        <>
          <section className="sector-hero-grid">
            <article className="sector-condition-card" style={{ '--risk-color': RISK_COLORS[risk] || '#708090' } as CSSProperties}>
              <div className="sector-condition-top"><span className="sector-intel-kicker">CURRENT MODEL CLASS</span><span className="sector-class-chip">{risk}</span></div>
              <strong>{sector.sector_id}</strong>
              <span>Latest backend sector overview</span>
              <div className="sector-condition-meta"><span>Serving model</span><b>{modelName || 'Metadata unavailable'}</b></div>
            </article>
            <article className="sector-big-metric"><span>Factor of Safety</span><strong>{valueFor(sector.factor_of_safety, '', 2).trim() || '—'}</strong><small>Physics output in the latest available sector record</small></article>
            <article className="sector-big-metric"><span>Deformation rate</span><strong>{valueFor(sector.deformation_rate_mm_day, 'mm/day', 2)}</strong><small>Stored telemetry feature</small></article>
            <article className="sector-big-metric"><span>Pore pressure</span><strong>{valueFor(sector.pore_pressure_kpa, 'kPa')}</strong><small>Stored telemetry feature</small></article>
          </section>

          <section className="sector-intel-grid">
            <article className="sector-panel sector-history-panel">
              <div className="sector-panel-heading">
                <div><span className="sector-intel-kicker">PERSISTED BACKEND RECORDS</span><h2><Activity size={17} /> Factor of Safety history</h2></div>
                <button className="sector-reload-button" onClick={loadData} disabled={loading}><RefreshCw size={13} className={loading ? 'refresh-spin' : ''} />{loading ? 'Loading' : 'Refresh'}</button>
              </div>
              {historyError ? (
                <div className="sector-history-error"><AlertCircle size={15} />{historyError}</div>
              ) : historyPoints.length > 0 ? (
                <>
                  <div className="sector-history-chart">
                    <div className="history-axis-labels"><span>Higher FoS</span><span>Lower FoS</span></div>
                    <svg viewBox="0 0 600 180" role="img" aria-label={`Factor of Safety across ${history.length} saved records for ${sector.sector_id}`}>
                      <line x1="18" y1="36" x2="582" y2="36" />
                      <line x1="18" y1="94" x2="582" y2="94" />
                      <line x1="18" y1="152" x2="582" y2="152" />
                      <polyline points={historyPoints.map((point) => `${point.x},${point.y}`).join(' ')} />
                      {historyPoints.map((point) => <circle key={point.record.id} cx={point.x} cy={point.y} r="4"><title>{`${displayTime(point.record.timestamp)} · FoS ${Number(point.record.factor_of_safety).toFixed(2)}`}</title></circle>)}
                    </svg>
                  </div>
                  <div className="sector-history-footer"><span>{history.length} saved predictions</span><span>{displayTime(history[0]?.timestamp)} → {displayTime(latestHistory?.timestamp)}</span></div>
                </>
              ) : (
                <div className="sector-no-history"><Clock3 size={18} />{loading ? 'Loading saved records…' : 'No saved prediction history is available for this sector.'}</div>
              )}
            </article>

            <article className="sector-panel sector-physics-panel">
              <div className="sector-panel-heading"><div><span className="sector-intel-kicker">ENGINEERING INPUTS</span><h2>Latest parameters</h2></div></div>
              <div className="sector-parameter-grid">
                {fields.map(([label, key, unit, digits]) => (
                  <div className="sector-parameter" key={key}><span>{label}</span><strong>{valueFor(sector[key], unit, digits)}</strong></div>
                ))}
              </div>
              <div className="sector-physics-note"><strong>Interpretation scope</strong><p>Factor of Safety is reported from the backend physics pipeline. Risk class is the stored serving-model classification. Both require qualified engineering review.</p></div>
            </article>
          </section>

          <section className="sector-panel sector-history-table-panel">
            <div className="sector-panel-heading"><div><span className="sector-intel-kicker">AUDITABLE RECORDS</span><h2>Recent saved predictions</h2></div><span className="sector-record-count">{history.length}</span></div>
            <div className="sector-history-table-wrap">
              <table className="sector-history-table">
                <thead><tr><th>Timestamp</th><th>Scenario</th><th>Physics class</th><th>Model class</th><th>Factor of Safety</th><th>Rainfall</th><th>Deformation</th></tr></thead>
                <tbody>
                  {[...history].reverse().slice(0, 8).map((record) => (
                    <tr key={record.id}>
                      <td>{displayTime(record.timestamp)}</td><td>{record.scenario_name || '—'}</td><td>{record.physics_category || '—'}</td><td>{record.ml_risk_label || '—'}</td>
                      <td>{valueFor(record.factor_of_safety, '', 2).trim() || '—'}</td><td>{valueFor(record.rainfall_mm, 'mm')}</td><td>{valueFor(record.deformation_rate_mm_day, 'mm/day', 2)}</td>
                    </tr>
                  ))}
                  {!history.length && !loading && <tr><td colSpan={7} className="sector-table-empty">No saved prediction records were returned.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <p className="sector-integrity-note"><ArrowDownRight size={14} /> Data and historical traces come from the configured backend. Synthetic records are not operational mine-site measurements.</p>
        </>
      )}
    </div>
  );
}
