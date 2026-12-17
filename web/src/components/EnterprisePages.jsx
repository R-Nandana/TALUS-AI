import React, { useEffect, useState } from 'react';
import { api, canWrite } from '../services/api';
import { normalizeAssistantResponse } from '../services/assistant';
import {
  Activity, AlertTriangle, BarChart3, BookOpen, Bot, Database,
  FileText, Layers3, Search, Settings, ShieldCheck
} from 'lucide-react';

const PAGE_COPY = {
  'Data Intelligence': { icon: Database, text: 'Explore synthetic TALUS records, distributions, missing values and sector-level statistics.' },
  'Risk Timeline': { icon: Activity, text: 'Trace historical risk changes, rainfall, deformation and Factor of Safety values.' },
  'TALUS AI Copilot': { icon: Bot, text: 'Rule-based, offline mining and geotechnical evidence assistant.' },
  'Evidence Explorer': { icon: Search, text: 'Retrace predictions to telemetry, physics outputs, model metadata and research artifacts.' },
  'Advanced Analytics': { icon: BarChart3, text: 'Monte Carlo screening, sensitivity, response surfaces and temporal risk trajectories.' },
  'Model Performance': { icon: ShieldCheck, text: 'Held-out evaluation, cross-validation and four-model comparison.' },
  'Explainable AI': { icon: Layers3, text: 'Local contributors, permutation importance and separate research Random Forest SHAP artifacts.' },
  'ML Rigor': { icon: BookOpen, text: 'Review robustness studies, sector hold-outs, ablations and calibration.' },
  'Research Documentation': { icon: BookOpen, text: 'Scientific limitations, physics assumptions and synthetic-data provenance.' },
  'Reports': { icon: FileText, text: 'Generate sector reports and the synthetic shift handover report.' },
  'Activity History': { icon: Activity, text: 'Review persisted alert and application audit events.' },
  'Settings': { icon: Settings, text: 'Configure workspace preferences and inspect authenticated role context.' },
  'System Health': { icon: ShieldCheck, text: 'Database, model, data provenance and service diagnostics.' },
};

export default function EnterprisePages({ page, sectors = [], onNavigate }) {
  const [model, setModel] = useState(null);
  const [summary, setSummary] = useState(null);
  const [health, setHealth] = useState(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rigor, setRigor] = useState(null);
  const [benchmarks, setBenchmarks] = useState(null);
  const [drift, setDrift] = useState(null);
  const [alertHist, setAlertHist] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  useEffect(() => {
    Promise.allSettled([
      api.getModelInfo(),
      api.getDataSummary(),
      api.getSystemHealthDetail(),
      api.getRigorSummary(),
      api.getPhysicsBenchmarks(),
      api.getModelDrift(),
      api.getAlertsHistory(),
    ]).then(([m, d, h, r, b, dr, ah]) => {
      if (m.status === 'fulfilled') setModel(m.value);
      if (d.status === 'fulfilled') setSummary(d.value);
      if (h.status === 'fulfilled') setHealth(h.value);
      if (r.status === 'fulfilled') setRigor(r.value?.benchmarks || null);
      if (b.status === 'fulfilled') setBenchmarks(b.value);
      if (dr.status === 'fulfilled') setDrift(dr.value);
      if (ah.status === 'fulfilled') setAlertHist(ah.value?.alerts || []);
    });
    if (canWrite()) {
      api.getAuditLogs().then((res) => setAuditLogs(res?.audit || res?.events || [])).catch(() => {});
    }
  }, [page]);

  const ask = async () => {
    if (!question.trim()) return;
    setBusy(true);
    try {
      setAnswer(normalizeAssistantResponse(await api.queryAssistant(question)));
    } catch (e) {
      setAnswer({ response: `Backend unavailable: ${e.message}`, rule_based: true });
    } finally {
      setBusy(false);
    }
  };

  const copy = PAGE_COPY[page] || PAGE_COPY['Data Intelligence'];
  const Icon = copy.icon;
  const performance = model?.performance || {};

  return (
    <div className="enterprise-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">TALUS INTELLIGENCE</span>
          <h1>{page}</h1>
        </div>
        <div className="source-chip"><span className="status-dot" /> Synthetic demonstration data</div>
      </div>

      <div className="content-intro">
        <div className="intro-icon"><Icon size={20} /></div>
        <div>
          <strong>Workspace overview</strong>
          <p>{copy.text}</p>
        </div>
      </div>

      {page === 'TALUS AI Copilot' ? (
        <div className="copilot-layout">
          <div className="card copilot-chat">
            <div className="chat-log">
              {answer ? (
                <div className="chat-answer">
                  <div className="chat-role">TALUS · Rule-based assistant</div>
                  <p>{answer.text}</p>
                </div>
              ) : (
                <div className="chat-empty">
                  <Bot size={28} />
                  <p>Ask a sector, physics or risk question. Responses are grounded in retrieved backend data and clearly identified as rule-based.</p>
                </div>
              )}
            </div>
            <div className="chat-input">
              <input value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} placeholder="Ask about Sector S4..." />
              <button className="primary-btn" onClick={ask} disabled={busy}>{busy ? 'Analyzing…' : 'Send'}</button>
            </div>
          </div>
          <div className="card suggested">
            <h3>Suggested questions</h3>
            {['Which sector requires engineering review?', 'Explain the risk for Sector S4.', 'What evidence supports this assessment?', 'Explain the limitations of the selected model.'].map(q => (
              <button key={q} onClick={() => setQuestion(q)}>{q}</button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="metric-grid">
            <div className="card metric-card"><span>Selected model</span><strong>{model?.selected_model || 'Loading'}</strong><small>5-fold stratified CV macro-F1</small></div>
            <div className="card metric-card"><span>Held-out accuracy</span><strong>{performance.accuracy ? `${(performance.accuracy * 100).toFixed(2)}%` : '—'}</strong><small>Synthetic test split</small></div>
            <div className="card metric-card"><span>Macro ROC-AUC</span><strong>{performance.roc_auc ? `${(performance.roc_auc * 100).toFixed(2)}%` : '—'}</strong><small>One-vs-rest, offline evaluation</small></div>
            <div className="card metric-card"><span>Dataset records</span><strong>{summary?.records ?? '—'}</strong><small>{summary?.data_origin || 'Synthetic project dataset'}</small></div>
          </div>

          <div className="workspace-grid">
            <div className="card">
              <div className="card-header"><h3>Sector intelligence</h3><span>{sectors.length} sectors</span></div>
              <div className="sector-list">
                {sectors.map(s => (
                  <button key={s.sector_id} onClick={() => onNavigate('Sector Analysis', s.sector_id)}>
                    <span className={`risk-dot risk-${(s.ml_risk_label || 'Low').toLowerCase()}`} />
                    <b>{s.sector_id}</b>
                    <span>{s.ml_risk_label}</span>
                    <strong>{Number(s.factor_of_safety || 0).toFixed(2)} FoS</strong>
                  </button>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="card-header"><h3>Scientific status</h3><span>Research prototype</span></div>
              <div className="status-rows">
                <div><span>Data origin</span><b>DEMO / SYNTHETIC</b></div>
                <div><span>Serving model</span><b>{model?.selected_model || 'Loading'}</b></div>
                <div><span>Database</span><b>{health?.database_backend || health?.database || 'Checking'}</b></div>
                <div><span>Published physics benchmarks</span><b>{benchmarks ? `${benchmarks.benchmarks?.filter(b => b.passed).length}/${benchmarks.total_benchmarks} passed` : 'Loading'}</b></div>
                <div><span>Model telemetry drift</span><b>{drift?.available ? `${drift.monitored_samples} samples checked` : (drift?.message || 'Pending history')}</b></div>
                <div><span>Safety controller status</span><b>Human geotechnical sign-off required</b></div>
              </div>
            </div>
          </div>

          {(['Model Performance', 'ML Rigor', 'Research Documentation'].includes(page)) && rigor && (
            <div className="workspace-grid" style={{ marginTop: '16px' }}>
              <div className="card">
                <div className="card-header"><h3>TALUS 3.0 Benchmark Suite</h3><span>Reproducible experiments</span></div>
                <div className="status-rows">
                  <div>
                    <span>Sensor Trust Engine (135 synthetic scenarios)</span>
                    <b>{rigor.sensor_trust?.detector_comparison?.find(d => d.detector.includes('TALUS'))?.f1_score ?? '—'} F1</b>
                  </div>
                  <div>
                    <span>Trust-Gated Temporal Warning (60 episodes)</span>
                    <b>{rigor.piml_and_temporal?.temporal_early_warning_walk_forward?.find(d => d.detector.includes('TALUS'))?.f1_score ?? '—'} F1</b>
                  </div>
                  <div>
                    <span>Monotonic PIML Consistency (5-fold OOF)</span>
                    <b>{rigor.piml_and_temporal?.piml_5fold_oof_comparison?.find(d => d.model.includes('PIML'))?.physics_monotonicity_consistency ?? '—'}</b>
                  </div>
                  <div>
                    <span>CV Material Classifier (held-out synthetic)</span>
                    <b>{rigor.cv_validation?.part_a_material_classifier_audit?.talus3_canonical_leak_free_serving?.accuracy ?? '—'} Acc</b>
                  </div>
                </div>
              </div>
              <div className="card">
                <div className="card-header"><h3>External Real-World Audit (CC-BY-4.0)</h3><span>Zenodo 10.5281/zenodo.21033260</span></div>
                <div className="status-rows">
                  <div>
                    <span>Gradenbach 1999 Extensometer Reset</span>
                    <b>{rigor.gradenbach_real_world?.part_a_real_anomaly_audit?.real_extensometer_reset_audit?.network_status ?? '—'} ({rigor.gradenbach_real_world?.part_a_real_anomaly_audit?.real_extensometer_reset_audit?.overall_reliability ?? '—'})</b>
                  </div>
                  <div>
                    <span>Clean 2005 Alpine Borehole</span>
                    <b>{rigor.gradenbach_real_world?.part_a_real_anomaly_audit?.real_clean_borehole_audit?.network_status ?? '—'} ({rigor.gradenbach_real_world?.part_a_real_anomaly_audit?.real_clean_borehole_audit?.overall_reliability ?? '—'})</b>
                  </div>
                  <div>
                    <span>Zero-Shot Multi-Year Domain Shift</span>
                    <b>95.8% clean FP (site recalibration required)</b>
                  </div>
                </div>
              </div>
            </div>
          )}

          {page === 'Activity History' && (
            <div className="workspace-grid" style={{ marginTop: '16px' }}>
              <div className="card">
                <div className="card-header"><h3>Persisted Alert History</h3><span>{alertHist.length} records</span></div>
                <div className="sector-list">
                  {alertHist.slice(0, 12).map((a) => (
                    <div key={a.id} style={{ padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '0.84rem' }}>
                      <b>{a.sector} · Level {a.level} ({a.status})</b> — {a.reason}
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{a.created_at} {a.demo ? '· DEMO' : ''}</div>
                    </div>
                  ))}
                  {alertHist.length === 0 && <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>No persisted alert events recorded yet.</div>}
                </div>
              </div>
              <div className="card">
                <div className="card-header"><h3>Authentication & Control Audit Log</h3><span>{canWrite() ? `${auditLogs.length} entries` : 'Engineer/Admin auth required'}</span></div>
                <div className="sector-list">
                  {auditLogs.slice(0, 12).map((ev, i) => (
                    <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '0.82rem' }}>
                      <b>{ev.action || ev.event || 'Event'}</b> — {ev.username || ev.actor || 'system'}
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{ev.created_at || ev.timestamp || ''}</div>
                    </div>
                  ))}
                  {auditLogs.length === 0 && (
                    <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>
                      {canWrite() ? 'No auth audit events logged in this session.' : 'Sign in as Engineer or Admin to inspect security & role audit logs.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
