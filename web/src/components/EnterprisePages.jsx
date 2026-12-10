import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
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

  useEffect(() => {
    Promise.allSettled([api.getModelInfo(), api.getDataSummary(), api.getSystemHealthDetail()])
      .then(([m, d, h]) => {
        if (m.status === 'fulfilled') setModel(m.value);
        if (d.status === 'fulfilled') setSummary(d.value);
        if (h.status === 'fulfilled') setHealth(h.value);
      });
  }, []);

  const ask = async () => {
    if (!question.trim()) return;
    setBusy(true);
    try {
      setAnswer(await api.queryAssistant(question));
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
                  <p>{answer.response || answer.answer || JSON.stringify(answer)}</p>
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
                <div><span>Database</span><b>{health?.database || 'Checking'}</b></div>
                <div><span>Safety use</span><b>Qualified human review required</b></div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
