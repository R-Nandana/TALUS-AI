import React, { useMemo, useState } from 'react';
import { Activity, AlertTriangle, Clock3, RefreshCw, Search, Signal, Siren, Waves } from 'lucide-react';

const RISK_COLORS = {
  Low: '#4ade80',
  Moderate: '#facc15',
  High: '#fb923c',
  Critical: '#f87171',
};

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function riskOf(sector) {
  return Object.keys(RISK_COLORS).find((risk) => risk.toLowerCase() === String(sector.ml_risk_label || '').toLowerCase()) || 'Unknown';
}

function formatTime(value) {
  if (!value) return 'Timestamp unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function MineControlRoom({ sectors = [], activeAlerts = [], connected, onRefresh, onNavigateToSector }) {
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('All risk levels');
  const [refreshing, setRefreshing] = useState(false);

  const orderedSectors = useMemo(() => {
    return [...sectors]
      .filter((sector) => riskFilter === 'All risk levels' || riskOf(sector) === riskFilter)
      .filter((sector) => String(sector.sector_id || '').toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) => String(a.sector_id).localeCompare(String(b.sector_id), undefined, { numeric: true }));
  }, [sectors, query, riskFilter]);

  const latestTimestamp = useMemo(() => {
    return sectors
      .map((sector) => sector.timestamp)
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
  }, [sectors]);

  const urgentCount = sectors.filter((sector) => ['High', 'Critical'].includes(riskOf(sector))).length;
  const criticalCount = sectors.filter((sector) => riskOf(sector) === 'Critical').length;
  const refresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="control-room-page">
      <header className="control-room-heading">
        <div>
          <div className="control-room-kicker"><span className={`connection-indicator ${connected ? 'online' : 'offline'}`} /> OPERATIONS WATCH · SYNTHETIC / HISTORICAL</div>
          <h1>Mine Control Room</h1>
          <p>Sector-by-sector telemetry and alert review from the latest records available to TALUS.</p>
        </div>
        <button className="control-refresh" onClick={refresh} disabled={refreshing}>
          <RefreshCw size={15} className={refreshing ? 'refresh-spin' : ''} />
          {refreshing ? 'Refreshing' : 'Refresh readings'}
        </button>
      </header>

      {!connected && (
        <div className="control-offline-banner"><Signal size={16} /> Backend is unavailable. Showing the last readings already loaded in this session.</div>
      )}

      <section className="control-status-band">
        <div className="control-status-primary">
          <span className="control-status-icon"><Activity size={19} /></span>
          <div><small>MONITORING MODE</small><strong>Historical demonstration</strong><span>Backend polled every 5 seconds · not a live mine connection</span></div>
        </div>
        <div className="control-status-stat"><small>SECTORS RETURNED</small><strong>{sectors.length}</strong></div>
        <div className="control-status-stat"><small>HIGH / CRITICAL</small><strong className={urgentCount ? 'warm-value' : ''}>{urgentCount}</strong></div>
        <div className="control-status-stat"><small>ACTIVE ALERTS</small><strong>{activeAlerts.length}</strong></div>
        <div className="control-status-time"><Clock3 size={15} /><span>Latest record<strong>{formatTime(latestTimestamp)}</strong></span></div>
      </section>

      <div className="control-room-columns">
        <section className="control-panel sector-watch-panel">
          <div className="control-panel-heading">
            <div><span className="control-overline">TELEMETRY WATCH</span><h2>Sector readings</h2></div>
            <span className="control-record-count">{orderedSectors.length} shown</span>
          </div>
          <div className="control-filters">
            <label className="control-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find sector…" /></label>
            <select value={riskFilter} onChange={(event) => setRiskFilter(event.target.value)} aria-label="Filter by risk">
              <option>All risk levels</option>
              {Object.keys(RISK_COLORS).map((risk) => <option key={risk}>{risk}</option>)}
            </select>
          </div>
          <div className="telemetry-sector-list">
            {orderedSectors.map((sector) => {
              const risk = riskOf(sector);
              const fos = numberOrNull(sector.factor_of_safety);
              return (
                <button className="telemetry-sector" key={sector.sector_id} onClick={() => onNavigateToSector?.(sector.sector_id)}>
                  <span className="telemetry-risk-indicator" style={{ '--risk-color': RISK_COLORS[risk] || '#94a3b8' }} />
                  <span className="telemetry-sector-main">
                    <span className="telemetry-sector-title"><strong>{sector.sector_id}</strong><em style={{ '--risk-color': RISK_COLORS[risk] || '#94a3b8' }}>{risk}</em></span>
                    <span className="telemetry-sector-time">{formatTime(sector.timestamp)}</span>
                    <span className="telemetry-sensors">
                      <span><small>FoS</small><b>{fos === null ? '—' : fos.toFixed(2)}</b></span>
                      <span><small>Rain</small><b>{numberOrNull(sector.rainfall_mm) === null ? '—' : `${Number(sector.rainfall_mm).toFixed(1)} mm`}</b></span>
                      <span><small>Pore pressure</small><b>{numberOrNull(sector.pore_pressure_kpa) === null ? '—' : `${Number(sector.pore_pressure_kpa).toFixed(1)} kPa`}</b></span>
                      <span><small>Deformation</small><b>{numberOrNull(sector.deformation_rate_mm_day) === null ? '—' : `${Number(sector.deformation_rate_mm_day).toFixed(2)} mm/day`}</b></span>
                    </span>
                  </span>
                  <span className="telemetry-chevron">→</span>
                </button>
              );
            })}
            {!orderedSectors.length && <div className="control-empty">No sector records match these filters.</div>}
          </div>
        </section>

        <aside className="control-right-rail">
          <section className="control-panel alert-feed-panel">
            <div className="control-panel-heading">
              <div><span className="control-overline">PERSISTED EVENTS</span><h2><Siren size={18} /> Alert feed</h2></div>
              <span className="alert-feed-count">{activeAlerts.length}</span>
            </div>
            {activeAlerts.map((alert) => (
              <article className="control-alert-event" key={alert.id}>
                <div className="event-marker"><AlertTriangle size={14} /></div>
                <div className="event-body">
                  <div className="event-title"><strong>{alert.sector || alert.sector_id || 'Sector unavailable'}</strong><span>LEVEL {alert.level}</span></div>
                  <p>{alert.reason || 'No reason supplied by the backend.'}</p>
                  <div className="event-meta"><time>{formatTime(alert.created_at)}</time>{alert.demo ? <b>DEMO</b> : null}</div>
                </div>
              </article>
            ))}
            {!activeAlerts.length && <div className="control-empty"><Waves size={18} /><span>No active alerts returned by the backend.</span></div>}
            <p className="alert-feed-disclaimer">Prototype alerts only. No external mine alarms or emergency actions are connected.</p>
          </section>

          <section className="control-panel risk-summary-panel">
            <div className="control-panel-heading"><div><span className="control-overline">SECTOR MIX</span><h2>Risk watch</h2></div></div>
            {['Critical', 'High', 'Moderate', 'Low'].map((risk) => {
              const count = sectors.filter((sector) => riskOf(sector) === risk).length;
              return <div className="risk-watch-row" key={risk}><span><i style={{ background: RISK_COLORS[risk] }} />{risk}</span><strong>{count}</strong></div>;
            })}
            <div className="risk-summary-note">{criticalCount} critical classification{criticalCount === 1 ? '' : 's'} in the returned sector records. Review the underlying evidence before operational use.</div>
          </section>
        </aside>
      </div>

      <footer className="control-room-footnote">All readings shown are stored project records from a synthetic demonstration dataset. They are not real-time mine-site telemetry.</footer>
    </div>
  );
}
