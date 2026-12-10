import React from 'react';

const NAV_ITEMS = [
  "Command Center",
  "Sector Analysis",
  "3D Hazard Simulator",
  "Worker Safety & Risk Zones",
  "AI Vision & YOLO",
  "Adaptive ML & TTA",
  "Emergency & TARP"
];

export default function Sidebar({ selectedModule, onSelectModule, onRunDemo }) {
  return (
    <aside className="st-sidebar">
      {/* Brand Header */}
      <div>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: '#f8fafc' }}>
          ⛰ TALUS OPS
        </h2>
        <div style={{ marginTop: '4px' }}>
          <span style={{ 
            fontFamily: 'monospace', 
            fontSize: '0.75rem', 
            padding: '2px 8px', 
            background: 'rgba(0,242,254,0.12)', 
            color: '#00f2fe', 
            borderRadius: '4px',
            border: '1px solid rgba(0,242,254,0.3)'
          }}>
            TIER-1 CYBER-DEFENSE
          </span>
        </div>
        <p style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '6px', marginBottom: 0 }}>
          PHYSICS-INFORMED OPEN-PIT DEFENSE
        </p>
      </div>

      {/* Divider */}
      <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '18px 0' }} />

      {/* Radio Nav Label */}
      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
        OPERATIONAL MODULES
      </div>

      {/* Radio Items */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
        {NAV_ITEMS.map((item) => {
          const isActive = selectedModule === item;
          return (
            <div
              key={item}
              onClick={() => onSelectModule(item)}
              className={`st-radio-item ${isActive ? 'active' : ''}`}
            >
              <div className="st-radio-dot">
                {isActive && <div className="st-radio-dot-inner" />}
              </div>
              <span>{item}</span>
            </div>
          );
        })}
      </div>

      {/* Divider */}
      <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '18px 0' }} />

      {/* Exam Demo Mode */}
      <div>
        <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#f8fafc', marginBottom: '8px' }}>
          Exam Demo Mode
        </div>
        <button
          onClick={onRunDemo}
          className="st-btn st-btn-primary"
          style={{ width: '100%', padding: '10px 14px' }}
        >
          ⚡ RUN SEVERE S4 DEMO
        </button>
        <p style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '12px', textAlign: 'center', marginBottom: 0 }}>
          TALUS v4.1 • Institutional Tier-1 Edition
        </p>
      </div>
    </aside>
  );
}
