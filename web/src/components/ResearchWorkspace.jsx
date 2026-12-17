import React, { useEffect, useState } from 'react';
import { api } from '../services/api';

function metric(value, suffix = '') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(4)}${suffix}`;
}

export default function ResearchWorkspace() {
  const [model, setModel] = useState(null);
  const [summary, setSummary] = useState(null);
  const [rigor, setRigor] = useState(null);
  const [benchmarks, setBenchmarks] = useState(null);
  const [drift, setDrift] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.allSettled([
      api.getModelInfo(),
      api.getDataSummary(),
      api.getRigorSummary(),
      api.getPhysicsBenchmarks(),
      api.getModelDrift(),
    ]).then(([m, d, r, p, dr]) => {
      if (m.status === 'fulfilled') setModel(m.value);
      if (d.status === 'fulfilled') setSummary(d.value);
      if (r.status === 'fulfilled') setRigor(r.value?.benchmarks || null);
      if (p.status === 'fulfilled') setBenchmarks(p.value);
      if (dr.status === 'fulfilled') setDrift(dr.value);
      if ([m, d, r, p, dr].every((item) => item.status === 'rejected')) {
        setError('Research artifacts could not be loaded from the backend.');
      }
    });
  }, []);

  const performance = model?.performance || {};
  const artifactKeys = Object.keys(rigor || {}).filter((key) => rigor[key]);
  const external = rigor?.gradenbach_real_world;

  return (
    <section className="enterprise-page">
      <div className="page-heading">
        <div><span className="eyebrow">SECONDARY NAVIGATION</span><h1>Research & Validation</h1></div>
        <div className="source-chip"><span className="status-dot" /> Persisted evaluation artifacts</div>
      </div>

      {error && <div className="assistant-error" role="alert">{error}</div>}

      <div className="metric-grid">
        <div className="card metric-card"><span>Selected model</span><strong>{model?.selected_model || 'Loading'}</strong><small>Serving model metadata</small></div>
        <div className="card metric-card"><span>Held-out accuracy</span><strong>{metric(performance.accuracy)}</strong><small>Persisted model metadata</small></div>
        <div className="card metric-card"><span>Macro F1</span><strong>{metric(performance.macro_f1)}</strong><small>Persisted model metadata</small></div>
        <div className="card metric-card"><span>Dataset records</span><strong>{summary?.records ?? '—'}</strong><small>{summary?.data_origin || 'Data provenance unavailable'}</small></div>
      </div>

      <div className="workspace-grid">
        <div className="card">
          <div className="card-header"><h3>Experimental methodology</h3><span>Leakage controls</span></div>
          <div className="status-rows">
            <div><span>Data origin</span><b>{summary?.data_origin || 'Unavailable'}</b></div>
            <div><span>Model provenance</span><b>{model?.model_version || 'Unavailable'}</b></div>
            <div><span>Physics benchmarks</span><b>{benchmarks ? `${benchmarks.benchmarks?.filter((item) => item.passed).length}/${benchmarks.total_benchmarks}` : 'Unavailable'}</b></div>
            <div><span>Drift monitor</span><b>{drift?.available ? `${drift.monitored_samples} samples` : (drift?.message || 'Unavailable')}</b></div>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3>Persisted research artifacts</h3><span>{artifactKeys.length} files</span></div>
          <div className="status-rows">
            {artifactKeys.map((key) => (
              <div key={key}><span>{key.replaceAll('_', ' ')}</span><b>Available</b></div>
            ))}
            {!artifactKeys.length && <div><span>Research results</span><b>Not available</b></div>}
          </div>
        </div>
      </div>

      <div className="workspace-grid" style={{ marginTop: '16px' }}>
        <div className="card">
          <div className="card-header"><h3>External validation</h3><span>CC-BY-4.0 Gradenbach</span></div>
          <div className="status-rows">
            <div><span>Artifact status</span><b>{external ? 'Available' : 'Not available'}</b></div>
            <div><span>Interpretation</span><b>Site recalibration required</b></div>
            <div><span>Operational use</span><b>Not field-validated</b></div>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3>Research limitations</h3><span>Human review required</span></div>
          <p className="research-copy">
            Experimental models are not deployed unless the serving pipeline uses them.
            Synthetic evaluation does not establish mine-site reliability. External
            validation is not a substitute for calibration and qualified engineering review.
          </p>
        </div>
      </div>
    </section>
  );
}
