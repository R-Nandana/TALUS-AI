import { useMemo, useState, type CSSProperties } from 'react';
import { Expand, Eye, EyeOff, Map, Minus, Mountain, Plus, RotateCcw } from 'lucide-react';
import type { SectorRecord } from '../types';

const RISK_COLORS: Record<string, string> = {
  Low: '#3d9b72',
  Moderate: '#c69a37',
  High: '#ce7445',
  Critical: '#c6534c',
  Unknown: '#708090',
};

function riskOf(sector?: SectorRecord) {
  if (!sector?.ml_risk_label) return 'Unknown';
  return Object.keys(RISK_COLORS).find((risk) => risk.toLowerCase() === String(sector.ml_risk_label).toLowerCase()) || 'Unknown';
}

function measurement(value: unknown, unit: string, digits = 1) {
  if (value === null || value === undefined || value === '') return '—';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed.toFixed(digits)} ${unit}` : '—';
}

function timeLabel(value?: string | null) {
  if (!value) return 'Timestamp unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

type Props = {
  sectors: SectorRecord[];
  selectedSector: string;
  onSelectSector: (sectorId: string) => void;
  onOpenAnalysis: (sectorId: string) => void;
};

export default function MineDigitalTwin({ sectors, selectedSector, onSelectSector, onOpenAnalysis }: Props) {
  const [zoom, setZoom] = useState(1);
  const [showContours, setShowContours] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const orderedSectors = useMemo(
    () => [...sectors].sort((a, b) => a.sector_id.localeCompare(b.sector_id, undefined, { numeric: true })),
    [sectors]
  );
  const selected = sectors.find((sector) => sector.sector_id === selectedSector) || orderedSectors[0];
  const selectedRisk = riskOf(selected);

  return (
    <div className={`digital-twin-page${expanded ? ' is-expanded' : ''}`}>
      <header className="digital-twin-heading">
        <div>
          <div className="twin-kicker"><Map size={14} /> SCHEMATIC MINE DIGITAL TWIN</div>
          <h1>Sector spatial view</h1>
          <p>Interactive sector markers and current backend readings. This procedural model is not surveyed terrain.</p>
        </div>
        <div className="twin-sector-count"><Mountain size={16} /><strong>{sectors.length}</strong><span>sectors available</span></div>
      </header>

      <div className="twin-layout">
        <section className="twin-viewport-card">
          <div className="twin-toolbar">
            <div className="twin-toolbar-label"><span className="twin-live-dot" /> SCHEMATIC TOPOGRAPHY <i>·</i> NO GEOGRAPHIC COORDINATES</div>
            <div className="twin-tools">
              <button onClick={() => setShowContours((value) => !value)} title="Toggle topographic contours">
                {showContours ? <Eye size={14} /> : <EyeOff size={14} />} Contours
              </button>
              <button onClick={() => setShowLabels((value) => !value)} title="Toggle sector labels">
                {showLabels ? <Eye size={14} /> : <EyeOff size={14} />} Labels
              </button>
              <button onClick={() => setZoom((value) => Math.max(0.8, Number((value - 0.1).toFixed(1))))} aria-label="Zoom out"><Minus size={14} /></button>
              <button onClick={() => setZoom((value) => Math.min(1.4, Number((value + 0.1).toFixed(1))))} aria-label="Zoom in"><Plus size={14} /></button>
              <button onClick={() => { setZoom(1); setExpanded(false); }} title="Reset view"><RotateCcw size={14} /></button>
              <button onClick={() => setExpanded((value) => !value)} title="Toggle fullscreen"><Expand size={14} /></button>
            </div>
          </div>

          <div className="twin-canvas">
            <div className="twin-coordinate-label twin-coordinate-north">N · SCHEMATIC ONLY</div>
            <svg className="twin-svg" viewBox="0 0 820 520" role="img" aria-label="Interactive schematic plan view of the open pit sectors">
              <defs>
                <pattern id="twin-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#718681" strokeOpacity=".13" strokeWidth="1" />
                </pattern>
                <radialGradient id="twin-pit-fill">
                  <stop offset="0%" stopColor="#526b63" stopOpacity=".5" />
                  <stop offset="100%" stopColor="#20312f" stopOpacity=".14" />
                </radialGradient>
              </defs>
              <rect width="820" height="520" fill="url(#twin-grid)" />
              <g transform={`translate(410 260) scale(${zoom}) translate(-410 -260)`}>
                {showContours && (
                  <g className="twin-contours">
                    <path d="M90 254 C132 100 284 54 421 66 C593 81 721 154 731 264 C742 381 608 463 432 466 C253 470 86 394 90 254Z" />
                    <path d="M139 256 C172 135 296 96 417 103 C564 110 676 168 683 263 C690 355 578 418 429 421 C284 424 135 362 139 256Z" />
                    <path d="M187 257 C211 168 310 138 414 141 C536 145 630 191 634 263 C639 330 550 374 427 378 C311 382 184 337 187 257Z" />
                    <path d="M241 258 C258 196 330 176 413 179 C504 181 580 211 582 263 C585 312 515 340 426 344 C341 347 239 313 241 258Z" />
                    <path d="M292 259 C306 224 356 210 414 212 C478 214 529 232 530 264 C531 294 481 309 424 311 C366 313 291 293 292 259Z" />
                  </g>
                )}
                <path d="M208 229 L275 165 L344 202 L406 143 L469 204 L540 166 L613 235 L573 302 L510 286 L448 354 L386 308 L319 354 L275 288 L218 300Z" fill="url(#twin-pit-fill)" stroke="#879b91" strokeOpacity=".55" strokeWidth="1.5" />
                <path d="M267 237 L310 195 L355 220 L405 177 L454 221 L506 194 L557 239 L531 285 L489 272 L445 319 L400 286 L354 319 L316 275 L279 283Z" fill="#263a35" stroke="#9eaaa0" strokeOpacity=".48" />
                <path d="M328 239 L355 217 L386 235 L407 213 L433 237 L460 220 L489 243 L470 271 L444 265 L416 293 L389 269 L360 289 L342 267Z" fill="#1b2b29" stroke="#a9b5a7" strokeOpacity=".48" />
                <path d="M390 245 L411 229 L432 244 L426 267 L404 277 L389 264Z" fill="#121e1e" stroke="#d3b476" strokeOpacity=".65" />
                <path d="M165 354 C230 408 312 420 377 390 M469 118 C542 119 600 145 637 187 M236 117 C278 93 316 82 349 81" fill="none" stroke="#c1aa75" strokeOpacity=".55" strokeWidth="3" strokeDasharray="9 7" />
                {orderedSectors.map((sector, index) => {
                  const angle = (index / Math.max(orderedSectors.length, 1)) * Math.PI * 2 - Math.PI / 2;
                  const x = 410 + Math.cos(angle) * 274;
                  const y = 260 + Math.sin(angle) * 177;
                  const risk = riskOf(sector);
                  const color = RISK_COLORS[risk];
                  const isSelected = sector.sector_id === selected?.sector_id;
                  return (
                    <g
                      key={sector.sector_id}
                      className={`twin-marker${isSelected ? ' selected' : ''}`}
                      transform={`translate(${x} ${y})`}
                      onClick={() => onSelectSector(sector.sector_id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') onSelectSector(sector.sector_id);
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`${sector.sector_id}: ${risk} risk`}
                    >
                      <circle r={isSelected ? 15 : 12} fill={color} fillOpacity=".18" stroke={color} strokeWidth={isSelected ? 2 : 1.5} />
                      <circle r="4" fill={color} />
                      {showLabels && <text y="28" textAnchor="middle">{sector.sector_id}</text>}
                    </g>
                  );
                })}
              </g>
            </svg>
            <div className="twin-coordinate-label twin-coordinate-scale">CONCEPTUAL TERRACES · NOT TO SCALE</div>
          </div>

          <div className="twin-legend">
            {Object.entries(RISK_COLORS).filter(([risk]) => risk !== 'Unknown').map(([risk, color]) => (
              <span key={risk}><i style={{ background: color }} />{risk}</span>
            ))}
            <span className="twin-road-legend"><i />Schematic haul-road trace</span>
          </div>
        </section>

        <aside className="twin-detail-panel">
          <div className="twin-detail-header">
            <div><span className="twin-overline">SELECTED SECTOR</span><h2>{selected?.sector_id || 'No sector selected'}</h2></div>
            {selected && <span className="twin-risk-badge" style={{ '--risk-color': RISK_COLORS[selectedRisk] } as CSSProperties}>{selectedRisk}</span>}
          </div>
          {selected ? (
            <>
              <div className="twin-fos-card">
                <span>Factor of Safety</span>
                <strong>{measurement(selected.factor_of_safety, '', 2).trim() || '—'}</strong>
                <small>Backend-reported value · timestamp {timeLabel(selected.timestamp)}</small>
              </div>
              <div className="twin-reading-grid">
                <Reading label="Rainfall" value={measurement(selected.rainfall_mm, 'mm')} />
                <Reading label="Pore pressure" value={measurement(selected.pore_pressure_kpa, 'kPa')} />
                <Reading label="Deformation" value={measurement(selected.deformation_rate_mm_day, 'mm/day', 2)} />
                <Reading label="Slope angle" value={measurement(selected.slope_angle_deg, '°')} />
              </div>
              <div className="twin-data-origin"><span>DATA ORIGIN</span><strong>Stored synthetic demonstration record</strong></div>
              <button className="twin-analysis-button" onClick={() => onOpenAnalysis(selected.sector_id)}>Open sector intelligence <span>→</span></button>
            </>
          ) : (
            <div className="twin-no-data">Sector details will appear when backend sector records are available.</div>
          )}
        </aside>
      </div>

      <p className="twin-disclaimer">TALUS is an engineering research prototype. This procedural illustration is for navigation only and is not a surveyed mine model or safety instrument.</p>
    </div>
  );
}

function Reading({ label, value }: { label: string; value: string }) {
  return <div className="twin-reading"><span>{label}</span><strong>{value}</strong></div>;
}
