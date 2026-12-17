/**
 * TALUS API Client Service
 * Connects directly to FastAPI backend (defaults to http://127.0.0.1:8000)
 */

export const API_BASE_URL = import.meta.env.VITE_TALUS_API_URL || 'http://127.0.0.1:8000';

let accessToken = null;
export let role='Demo';
export const canWrite=()=>!!accessToken && /^(engineer|administrator|admin)$/i.test(role);
export const canAdmin=()=>!!accessToken && /^(administrator|admin)$/i.test(role);

async function fetchJson(endpoint, options = {}) {
  try {
    const res = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        'Accept': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      if(res.status===401 && accessToken){accessToken=null;role='Demo';throw Error('Session expired. Sign in again.')}
      const errText = await res.text();
      let errMsg = `HTTP ${res.status}: ${res.statusText}`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed.detail) errMsg = typeof parsed.detail === 'string' ? parsed.detail : JSON.stringify(parsed.detail);
      } catch (e) {
        if (errText) errMsg = errText;
      }
      throw new Error(errMsg);
    }
    return await res.json();
  } catch (err) {
    console.error(`API Error on ${endpoint}:`, err);
    throw err;
  }
}

export const api = {
  login: async (username, password) => {
    accessToken = null;role='Demo';
    const result = await fetchJson('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    accessToken = result.access_token;role=result.role||result.user?.role||'Viewer';
    return result;
  },
  // System & Meta
  getHealth: () => fetchJson('/health'),
  getSystemHealthDetail: () => fetchJson('/system/health-detail'),
  getUsers: () => fetchJson('/auth/users'),
  createUser: (payload) =>
    fetchJson('/auth/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  getModelInfo: () => fetchJson('/model-info'),
  getDataSummary: () => fetchJson('/data-summary'),

  // Mine & Telemetry
  getMineOverview: () => fetchJson('/mine/overview'),
  getSectorHistory: (sectorId, limit = 60) => fetchJson(`/sector/${sectorId}/history?limit=${limit}`),
  getSectorTTF: (sectorId) => fetchJson(`/sector/${sectorId}/ttf`),

  // Physics & ML Assessment
  predictSectorRisk: (payload) =>
    fetchJson('/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  simulatePoF: (payload) =>
    fetchJson('/simulate/pof', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  getPhysicsResponseSurfaces: (payload) =>
    fetchJson('/physics/response-surfaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  simulateSensitivity: (payload) =>
    fetchJson('/simulate/sensitivity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  simulateRecommendations: (payload) =>
    fetchJson('/simulate/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  // Workers & Geofence
  getWorkersStatus: () => fetchJson('/workers/status'),

  // Alerts & TARP
  getActiveAlerts: () => fetchJson('/alerts/active'),
  getAlertsHistory: () => fetchJson('/alerts/history'),
  triggerDemoAlert: (sector = 'S4', level = 3, reason = 'Operator triggered emergency drill') =>
    fetchJson('/alerts/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sector, level, reason, demo: true })
    }),
  acknowledgeAlert: (alertId, acknowledgedBy = 'Chief Geotechnical Officer') =>
    fetchJson(`/alerts/${alertId}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acknowledged_by: acknowledgedBy })
    }),
  markAlertUnderReview: (alertId) =>
    fetchJson(`/alerts/${alertId}/review`, {
      method: 'POST'
    }),
  resolveAlert: (alertId) =>
    fetchJson(`/alerts/${alertId}/resolve`, {
      method: 'POST'
    }),
  triggerCriticalDemo: () =>
    fetchJson('/demo/critical', {
      method: 'POST'
    }),

  // Model Drift & TTA
  getModelDrift: () => fetchJson('/model/drift'),
  getTtaProfiles: () => fetchJson('/tta/profiles'),
  simulateTta: (mineKey = 'mine_alpha') => fetchJson(`/simulate/tta?mine_key=${mineKey}`, { method: 'POST' }),

  // Vision & YOLO
  detectYolo: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE_URL}/yolo/detect`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      body: formData
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  },
  classifyImage: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE_URL}/image/classify`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      body: formData
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  },
  screenGeologicalVision: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE_URL}/vision/geological-screen`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      body: formData
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  },

  // TALUS 3.0 Sensor Trust, Uncertainty, Temporal & Rigor Benchmarks
  predictTrustAware: (payload, idempotencyKey = null) =>
    fetchJson('/predict/trust-aware', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
      },
      body: JSON.stringify(payload)
    }),
  simulateSensorFault: (sectorId = 'S4', faultMode = 'normal', seed = 42) =>
    fetchJson('/simulate/sensor-fault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sector_id: sectorId, fault_mode: faultMode, seed })
    }),
  analyzeTemporalRisk: (payload) =>
    fetchJson('/temporal/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  getPhysicsBenchmarks: () => fetchJson('/research/physics-benchmarks'),
  getRigorSummary: () => fetchJson('/research/rigor-summary'),
  getAuditLogs: () => fetchJson('/auth/audit'),

  // Voice & Chat Assistant
  queryAssistant: (query, sectorId = null) =>
    fetchJson('/assistant/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, sector_id: sectorId })
    }),
  transcribeWhisper: async (audioBlob, filename = 'speech.wav') => {
    const formData = new FormData();
    formData.append('file', audioBlob, filename);
    const res = await fetch(`${API_BASE_URL}/assistant/whisper`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  },

  // Report PDF URL
  getReportPdfUrl: (sectorId) => `${API_BASE_URL}/report/${sectorId}.pdf`,
  getAssessmentPdfUrl: (assessmentId) => `${API_BASE_URL}/assessment/${assessmentId}/report.pdf`,
  getAssessmentCsvUrl: (assessmentId) => `${API_BASE_URL}/assessment/${assessmentId}/report.csv`
};
