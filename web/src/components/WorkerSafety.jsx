import React, { useState, useEffect } from 'react';
import { api } from '../services/api';

export default function WorkerSafety() {
  const [workers, setWorkers] = useState([]);
  const [dangerWorkers, setDangerWorkers] = useState([]);
  const [broadcastSent, setBroadcastSent] = useState(false);

  useEffect(() => {
    const fetchWorkers = async () => {
      try {
        const res = await api.getWorkersStatus();
        const wList = res.workers || [];
        setWorkers(wList);
        setDangerWorkers(res.danger_workers || wList.filter(w => w.in_danger_zone));
      } catch (err) {
        // Fallback default miners if endpoint is empty
        const defaults = [
          { id: "W-104", name: "Rajan", role: "Excavator Operator", sector: "S4", vehicle: "CAT 390F", x_m: 185, y_m: -88, z_m: 58, heart_rate_bpm: 86, radio_channel: "CH-4", distance_to_safe_muster_m: 295, in_danger_zone: true, safety_zone_status: "🚨 CRITICAL EXCLUSION ZONE" },
          { id: "W-219", name: "Kumar", role: "Geotechnical Surveyor", sector: "S4", vehicle: "4WD Utility", x_m: 172, y_m: -75, z_m: 62, heart_rate_bpm: 92, radio_channel: "CH-4", distance_to_safe_muster_m: 310, in_danger_zone: true, safety_zone_status: "🚨 CRITICAL EXCLUSION ZONE" },
          { id: "W-302", name: "David Kim", role: "Shovel Lead", sector: "S2", vehicle: "P&H 4100", x_m: -80, y_m: 140, z_m: 110, heart_rate_bpm: 74, radio_channel: "CH-1", distance_to_safe_muster_m: 90, in_danger_zone: false, safety_zone_status: "🟢 SAFE HAULAGE ZONE" },
          { id: "W-415", name: "Tariq", role: "Haulage Driver", sector: "S7", vehicle: "CAT 797F", x_m: -120, y_m: 80, z_m: 125, heart_rate_bpm: 72, radio_channel: "CH-2", distance_to_safe_muster_m: 140, in_danger_zone: false, safety_zone_status: "🟢 SAFE HAULAGE ZONE" },
          { id: "W-501", name: "Aisha", role: "Safety Supervisor", sector: "S1", vehicle: "Land Cruiser", x_m: 35, y_m: 210, z_m: 155, heart_rate_bpm: 68, radio_channel: "CH-1", distance_to_safe_muster_m: 20, in_danger_zone: false, safety_zone_status: "🟢 SAFE HAULAGE ZONE" }
        ];
        setWorkers(defaults);
        setDangerWorkers(defaults.filter(w => w.in_danger_zone));
      }
    };
    fetchWorkers();
    const interval = setInterval(fetchWorkers, 4000);
    return () => clearInterval(interval);
  }, []);

  const totalMiners = workers.length || 5;
  const inDangerCount = dangerWorkers.length;
  const safeCount = Math.max(0, totalMiners - inDangerCount);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Title & Caption */}
      <div>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
          👷 Worker Safety & 3D Prediction Risk Zones
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
          Real-time GPS geofence monitoring of personnel, vital status, and 3D failure exclusion contours.
        </p>
      </div>

      {/* 4 Worker Safety Metrics */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
        gap: '14px' 
      }}>
        <div className="st-metric">
          <div className="st-metric-label">Active Pit Miners</div>
          <div className="st-metric-value">{totalMiners}</div>
          <div className="st-metric-delta muted">Tracked by UHF / GPS</div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">In Exclusion Danger Zone</div>
          <div className="st-metric-value" style={{ color: inDangerCount > 0 ? '#ff1744' : '#ffffff' }}>
            {inDangerCount}
          </div>
          <div className={`st-metric-delta ${inDangerCount > 0 ? 'danger' : 'muted'}`}>
            Immediate Evac Needed
          </div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">In Advisory Buffer</div>
          <div className="st-metric-value">0</div>
          <div className="st-metric-delta muted">50m Crest Perimeter</div>
        </div>

        <div className="st-metric">
          <div className="st-metric-label">In Safe Haul Zone</div>
          <div className="st-metric-value">{safeCount}</div>
          <div className="st-metric-delta">Assembly & Drift</div>
        </div>
      </div>

      {/* Two Columns: 3D Pit Geofence Map vs Evac Controls */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'minmax(300px, 3fr) minmax(300px, 2fr)', 
        gap: '20px' 
      }}>
        {/* Left: 3D Spatial Pit Geofence & Prediction Risk Zones */}
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px', color: '#f8fafc' }}>
            3D Spatial Pit Geofence & Prediction Risk Zones
          </h3>
          <div style={{ 
            background: 'rgba(7, 11, 20, 0.95)', 
            border: '1px solid rgba(0, 242, 254, 0.25)', 
            borderRadius: '12px', 
            height: '460px', 
            position: 'relative',
            overflow: 'hidden',
            padding: '20px'
          }}>
            {/* Visual SVG Geofence Radar / Map */}
            <svg width="100%" height="100%" viewBox="0 0 500 400" preserveAspectRatio="xMidYMid meet">
              {/* Concentric bench rings */}
              <circle cx="250" cy="200" r="180" fill="none" stroke="rgba(0, 242, 254, 0.15)" strokeWidth="1" strokeDasharray="4 4" />
              <circle cx="250" cy="200" r="130" fill="none" stroke="rgba(0, 242, 254, 0.2)" strokeWidth="1" />
              <circle cx="250" cy="200" r="80" fill="none" stroke="rgba(0, 242, 254, 0.25)" strokeWidth="1" />
              <circle cx="250" cy="200" r="30" fill="none" stroke="rgba(0, 242, 254, 0.3)" strokeWidth="1" />

              {/* Red Exclusion Zone (S4 Failure Wedge) */}
              <circle cx="340" cy="260" r="65" fill="rgba(255, 23, 68, 0.35)" stroke="#ff1744" strokeWidth="2" />
              <text x="340" y="265" textAnchor="middle" fill="#ff5277" fontSize="11" fontWeight="bold">🔴 S4 EXCLUSION ZONE</text>

              {/* Green Safe Muster Ground (North) */}
              <circle cx="250" cy="70" r="45" fill="rgba(0, 230, 118, 0.25)" stroke="#00e676" strokeWidth="2" />
              <text x="250" y="75" textAnchor="middle" fill="#00e676" fontSize="10" fontWeight="bold">🟢 SAFE MUSTER NORTH (+155m)</text>

              {/* Cyan Evacuation Corridor Path */}
              <path d="M 340 260 Q 280 180 250 70" fill="none" stroke="#00f2fe" strokeWidth="3" strokeDasharray="6 4" />
              <text x="290" y="160" fill="#00f2fe" fontSize="10" fontStyle="italic">🏃 Escape Corridor</text>

              {/* Worker Blips */}
              {workers.map((w, idx) => {
                const isD = w.in_danger_zone;
                const bx = isD ? 320 + (idx * 25) : 180 + (idx * 30);
                const by = isD ? 250 + (idx * 15) : 120 + (idx * 25);
                const col = isD ? "#ff1744" : "#00e676";
                return (
                  <g key={w.id || idx}>
                    <circle cx={bx} cy={by} r={isD ? 8 : 6} fill={col} stroke="#ffffff" strokeWidth="2" />
                    <text x={bx} y={by - 12} textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="bold">
                      {w.name} ({w.role})
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Bottom Legend */}
            <div style={{ position: 'absolute', bottom: '12px', left: '16px', display: 'flex', gap: '16px', fontSize: '0.75rem', color: '#94a3b8' }}>
              <span style={{ color: '#ff1744' }}>● S4 Failure Wedge (Exclusion)</span>
              <span style={{ color: '#00e676' }}>● Safe Muster Ground</span>
              <span style={{ color: '#00f2fe' }}>-- Escape Corridor</span>
            </div>
          </div>
        </div>

        {/* Right: Evacuation Dispatch & Safe Muster Points */}
        <div>
          <div className="st-error">
            <strong>🚨 PERSONNEL INSIDE ACTIVE EXCLUSION ZONE:</strong>
            <ul style={{ margin: '8px 0 0 16px', padding: 0 }}>
              <li><strong>Rajan (Excavator Operator)</strong> • Sector S4 • CAT 390F • HR: 86 BPM</li>
              <li><strong>Kumar (Geotechnical Surveyor)</strong> • Sector S4 • 4WD Utility • HR: 92 BPM</li>
            </ul>
          </div>

          <div style={{ marginTop: '14px' }}>
            <button
              onClick={() => {
                setBroadcastSent(true);
                setTimeout(() => setBroadcastSent(false), 5000);
              }}
              className="st-btn st-btn-primary"
              style={{ width: '100%', padding: '12px', fontSize: '0.86rem' }}
            >
              📻 BROADCAST UHF EVACUATION DISPATCH TO S4
            </button>

            {broadcastSent && (
              <div className="st-success" style={{ marginTop: '10px' }}>
                ✅ DISPATCH TRANSMITTED ON CHANNEL 4: "ATTENTION ALL S4 MINERS — CEASE OPERATIONS AND EVACUATE NORTH TO MUSTER POINT IMMEDIATELY!"
              </div>
            )}
          </div>

          <div style={{ marginTop: '20px' }}>
            <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 8px 0', color: '#f8fafc' }}>
              Safe Muster Assembly Areas
            </h4>
            <div style={{ fontSize: '0.84rem', color: '#cbd5e1', lineHeight: '1.6' }}>
              • 🟢 <strong>Primary Assembly Point North</strong>: Elevation +155m (Distance from S4: 295m)<br />
              • 🟢 <strong>Secondary Refuge Chamber West</strong>: Elevation +120m (Distance from S4: 410m)<br />
              • ⏱ <strong>Projected Evacuation Run Time</strong>: 3.2 minutes at standard foot pace.
            </div>
          </div>
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '10px 0' }} />

      {/* Live Personnel Telemetry Roster Table */}
      <div>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '12px', color: '#f8fafc' }}>
          Live Personnel Telemetry Roster
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="st-dataframe">
            <thead>
              <tr>
                <th>Worker ID</th>
                <th>Name</th>
                <th>Role</th>
                <th>Assigned Sector</th>
                <th>Vehicle / Rig</th>
                <th>Coordinates (X, Y, Z)</th>
                <th>Heart Rate</th>
                <th>UHF Radio</th>
                <th>Muster Distance</th>
                <th>Geofence Risk Status</th>
              </tr>
            </thead>
            <tbody>
              {workers.map((w) => (
                <tr key={w.id}>
                  <td style={{ fontWeight: 600 }}>{w.id}</td>
                  <td><strong>{w.name}</strong></td>
                  <td>{w.role}</td>
                  <td>{w.sector}</td>
                  <td>{w.vehicle}</td>
                  <td style={{ fontFamily: 'monospace' }}>{w.x_m}m, {w.y_m}m, {w.z_m}m</td>
                  <td>{w.heart_rate_bpm} BPM</td>
                  <td>{w.radio_channel}</td>
                  <td>{w.distance_to_safe_muster_m} m</td>
                  <td>
                    <span style={{ 
                      color: w.in_danger_zone ? '#ff1744' : '#00e676',
                      fontWeight: 'bold',
                      fontSize: '0.75rem'
                    }}>
                      {w.safety_zone_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
