import React from 'react';

export default function StreamlitHeader({
  connected = true,
  tarpLevel = 0,
  soundEnabled = true,
  setSoundEnabled,
  language = 'en-IN',
  setLanguage,
  onTriggerSiren
}) {
  const alertBadgeClass = { 0: "badge-l0", 1: "badge-l1", 2: "badge-l2", 3: "badge-l3" }[tarpLevel] || "badge-l0";
  const alertBadgeLabel = { 0: "L0 NORMAL", 1: "L1 ADVISORY", 2: "L2 WARNING", 3: "L3 EVACUATE" }[tarpLevel] || "L0 NORMAL";

  return (
    <header className="st-header">
      <div style={{ 
        maxWidth: '1600px', 
        margin: '0 auto', 
        display: 'grid', 
        gridTemplateColumns: 'minmax(280px, 4.2fr) minmax(130px, 1.6fr) minmax(130px, 1.6fr) minmax(140px, 1.6fr) minmax(100px, 1.1fr) minmax(130px, 1.5fr)',
        gap: '14px',
        alignItems: 'center'
      }}>
        {/* Col 0: Title & Subtitle */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
              ⛰ TALUS
            </h3>
            <span style={{ 
              fontFamily: 'monospace', 
              fontSize: '0.72rem', 
              padding: '2px 6px', 
              background: 'rgba(0,242,254,0.15)', 
              color: '#00f2fe', 
              borderRadius: '4px',
              border: '1px solid rgba(0,242,254,0.3)'
            }}>
              TIER-1 CYBER-DEFENSE
            </span>
          </div>
          <p style={{ fontSize: '0.76rem', color: '#94a3b8', margin: '3px 0 0 0' }}>
            Physics-Informed Real-Time Geotechnical Intelligence • Pit Spatial Defense
          </p>
        </div>

        {/* Col 1: MINE TARP LEVEL */}
        <div>
          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
            MINE TARP LEVEL
          </div>
          <div style={{ marginTop: '3px' }}>
            <span className={`badge-neon ${alertBadgeClass}`}>
              {alertBadgeLabel}
            </span>
          </div>
        </div>

        {/* Col 2: SYSTEM LINK */}
        <div>
          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
            SYSTEM LINK
          </div>
          <div style={{ marginTop: '3px' }}>
            <span style={{ 
              fontFamily: 'monospace', 
              fontSize: '0.75rem', 
              padding: '2px 8px', 
              background: connected ? 'rgba(0, 230, 118, 0.12)' : 'rgba(255, 23, 68, 0.12)', 
              color: connected ? '#00e676' : '#ff1744', 
              borderRadius: '4px',
              border: `1px solid ${connected ? 'rgba(0, 230, 118, 0.3)' : 'rgba(255, 23, 68, 0.3)'}`,
              fontWeight: 600
            }}>
              {connected ? '🟢 ONLINE (8000)' : '🔴 OFFLINE'}
            </span>
          </div>
        </div>

        {/* Col 3: SIREN ALARM BUTTON */}
        <div>
          <button
            onClick={onTriggerSiren}
            className="st-btn st-btn-primary"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.78rem' }}
          >
            🚨 SIREN ALARM
          </button>
        </div>

        {/* Col 4: SOUND TOGGLE */}
        <div>
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="st-btn"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.78rem' }}
          >
            {soundEnabled ? '🔊 SOUND' : '🔇 MUTE'}
          </button>
        </div>

        {/* Col 5: LANGUAGE SELECT */}
        <div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="st-select"
            style={{ padding: '6px 8px', fontSize: '0.78rem' }}
          >
            <option value="en-IN">English (en-IN)</option>
            <option value="ta-IN">தமிழ் (ta-IN)</option>
            <option value="hi-IN">हिन्दी (hi-IN)</option>
          </select>
        </div>
      </div>
    </header>
  );
}
