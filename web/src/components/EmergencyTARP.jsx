import {canWrite} from '../services/api';
import {read,remember} from '../services/demo';
import React, { useState, useEffect } from 'react';
import { api } from '../services/api';

export default function EmergencyTARP({ 
  targetSector,setTargetSector,sectors = [], 
  activeAlerts = [], 
  onRefreshAlerts,
  onNavigateToModule 
}) {
  const [drills,setDrills]=useState(()=>read('drills'));
  useEffect(()=>{const update=()=>setDrills(read('drills'));window.addEventListener('talus:drills',update);return ()=>window.removeEventListener('talus:drills',update)},[]);
  useEffect(()=>setAlertSuccess(''),[targetSector]);
  const [tarpTriggerLevel, setTarpTriggerLevel] = useState(3);
  const [triggerCause, setTriggerCause] = useState("Radar velocity threshold exceeded (>25 mm/day)");
  const [alertSuccess, setAlertSuccess] = useState("");
  const [historyAlerts, setHistoryAlerts] = useState([]);

  // Chatbot State
  const [chatHistory, setChatHistory] = useState([
    { role: "ai", text: "TALUS Autonomous Mine Safety Copilot online. How can I assist you with slope stability, live telemetry, worker safety, or emergency TARP today?" }
  ]);
  const [userInput, setUserInput] = useState("");
  const [isQuerying, setIsQuerying] = useState(false);

  useEffect(() => {
    api.getAlertsHistory().then(res => {
      setHistoryAlerts(res.alerts || []);
    }).catch(() => {});
  }, [activeAlerts]);

  const handleDispatchAlert = async () => {
    try {
      if(!triggerCause.trim()) throw Error('Enter a reason.');
      if(!canWrite()){
        remember('drills',{sector:targetSector,level:tarpTriggerLevel,reason:triggerCause.trim()});
        setAlertSuccess('Drill saved on this device. No notification sent.');return;
      }
      const res = await api.triggerDemoAlert(targetSector, tarpTriggerLevel, triggerCause);
      setAlertSuccess(`Dispatched TARP Alert #${res.alert?.id || 'TEST'} to Sector ${targetSector}!`);
      setTimeout(() => setAlertSuccess(""), 6000);
      onRefreshAlerts();
    } catch (e) {
      setAlertSuccess(`Could not record alert: ${e.message}`);
    }
  };

  const handleSendPrompt = async (promptText) => {
    const q = promptText || userInput;
    if (!q.trim()) return;

    setChatHistory(prev => [...prev, { role: "user", text: q }]);
    setUserInput("");
    setIsQuerying(true);

    try {
      const res = await api.queryAssistant(q);
      const answer = res.response || res.message || res.text || JSON.stringify(res);
      setChatHistory(prev => [...prev, { role: "ai", text: answer }]);

      if (res.navigation_target && onNavigateToModule) {
        onNavigateToModule(res.navigation_target);
      }
    } catch (err) {
      setChatHistory(prev => [...prev, { role: "ai", text: `Error processing query: ${err.message}` }]);
    } finally {
      setIsQuerying(false);
    }
  };

  const sectorList = sectors.map(s => s.sector_id).length > 0 
    ? sectors.map(s => s.sector_id) 
    : ["S1","S2","S3","S4","S5","S6","S7","S8","S9","S10"];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Title & Caption */}
      <div>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
          Alert Centre
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
          Trigger Action Response Plan (TARP) practice. Demo drills stay in this browser and never notify workers.
        </p>
      </div>

      {/* Two Columns: Dispatch Alert vs Server alert history */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,330px),1fr))', gap: '24px' }}>
        
        {/* Col 1: {canWrite()?'Server test alert':'Local TARP drill'} */}
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '12px' }}>
            {canWrite()?'Server test alert':'Local TARP drill'}
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '0.82rem', color: '#cbd5e1', display: 'block', marginBottom: '6px' }}>
                Target Sector
              </label>
              <select
                value={targetSector}
                onChange={(e) => setTargetSector(e.target.value)}
                className="st-select"
              >
                {sectorList.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '0.82rem', color: '#cbd5e1', display: 'block', marginBottom: '6px' }}>
                TARP Trigger Level: <strong>{["L0 Normal", "L1 Advisory", "L2 Warning", "L3 Evacuate"][tarpTriggerLevel]}</strong>
              </label>
              <input
                type="range"
                min="0"
                max="3"
                step="1"
                value={tarpTriggerLevel}
                onChange={(e) => setTarpTriggerLevel(parseInt(e.target.value))}
                style={{ width: '100%', accentColor: '#ff1744' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: '#94a3b8', marginTop: '4px' }}>
                <span>L0 Normal</span>
                <span>L1 Advisory</span>
                <span>L2 Warning</span>
                <span style={{ color: '#ff1744', fontWeight: 'bold' }}>L3 Evacuate</span>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.82rem', color: '#cbd5e1', display: 'block', marginBottom: '6px' }}>
                Alert Trigger Cause
              </label>
              <input
                type="text"
                maxLength={500} value={triggerCause}
                onChange={(e) => setTriggerCause(e.target.value)}
                className="st-input"
              />
            </div>

            <button
              onClick={handleDispatchAlert}
              className="st-btn st-btn-primary"
              style={{ width: '100%', padding: '11px', marginTop: '6px' }}
            >
              {canWrite()?'Record server test alert':'Record drill on this device'}
            </button>

            {alertSuccess && (
              <div className="st-success">{alertSuccess}</div>
            )}
          </div>
        </div>

        {/* Col 2: Server alert history */}
        <div>
          <h3>Local drill history</h3>
          <div style={{maxHeight:180,overflow:'auto',overflowWrap:'anywhere'}}>{drills.length?drills.map((d,i)=><p key={i}><strong>{d.sector} · L{d.level}</strong> · {new Date(d.time).toLocaleString()}<br/>{d.reason}</p>):'No local drills yet.'}</div>
          <h3 style={{marginTop:20}}>
            Server alert history
          </h3>

          <div style={{ overflowX: 'auto' }}>
            <table className="st-dataframe">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Sector</th>
                  <th>Level</th>
                  <th>Status</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {historyAlerts.length > 0 ? (
                  historyAlerts.slice(0, 6).map((a, i) => (
                    <tr key={a.id || i}>
                      <td>#{a.id}</td>
                      <td><strong>{a.sector_id || a.sector}</strong></td>
                      <td>
                        <span style={{ 
                          color: a.level === 3 ? '#ff1744' : a.level === 2 ? '#f97316' : '#00e676',
                          fontWeight: 'bold'
                        }}>
                          Level {a.level}
                        </span>
                      </td>
                      <td>{a.status || "ACTIVE"}</td>
                      <td style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>{a.reason}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>
                      No prior alerts logged.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '14px 0' }} />

      {/* INTERACTIVE TALUS GEOTECHNICAL AI CHATBOT matching Streamlit line 1161 */}
      <div>
        <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 4px 0', color: '#f8fafc' }}>
          💬 TALUS Conversational AI Copilot (Interactive Chatbot)
        </h3>
        <p style={{ color: '#94a3b8', fontSize: '0.84rem', margin: '0 0 16px 0' }}>
          Ask anything about mine slope physics, live telemetry, worker safety, what-if scenarios, or viva questions.
        </p>

        {/* Suggested Prompt Chips */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', marginBottom: '16px' }}>
          <button
            onClick={() => handleSendPrompt("Which sector is most critical?")}
            className="st-btn"
            style={{ fontSize: '0.82rem', padding: '8px 12px' }}
          >
            Which sector is critical?
          </button>
          <button
            onClick={() => handleSendPrompt("What is the status of Sector 4?")}
            className="st-btn"
            style={{ fontSize: '0.82rem', padding: '8px 12px' }}
          >
            Status of Sector 4?
          </button>
          <button
            onClick={() => handleSendPrompt("Is Worker Rajan safe?")}
            className="st-btn"
            style={{ fontSize: '0.82rem', padding: '8px 12px' }}
          >
            Is Worker Rajan safe?
          </button>
          <button
            onClick={() => handleSendPrompt("What is factor of safety formula and limits?")}
            className="st-btn"
            style={{ fontSize: '0.82rem', padding: '8px 12px' }}
          >
            Explain FoS formula
          </button>
        </div>

        {/* Chat Conversation Box */}
        <div style={{ 
          background: 'rgba(7, 11, 20, 0.95)', 
          border: '1px solid rgba(0, 242, 254, 0.22)', 
          borderRadius: '12px', 
          padding: '16px',
          minHeight: '260px',
          maxHeight: '440px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          {chatHistory.map((msg, i) => (
            <div key={i} className={msg.role === "user" ? "st-chat-user" : "st-chat-ai"}>
              <div style={{ fontSize: '0.74rem', color: msg.role === "user" ? '#94a3b8' : '#00f2fe', fontWeight: 'bold', marginBottom: '3px' }}>
                {msg.role === "user" ? "👤 OPERATOR" : "🤖 TALUS AI COPILOT"}
              </div>
              <div>{msg.text}</div>
            </div>
          ))}
          {isQuerying && (
            <div className="st-chat-ai">
              <div style={{ fontSize: '0.74rem', color: '#00f2fe', fontWeight: 'bold' }}>🤖 TALUS AI COPILOT</div>
              <div style={{ color: '#94a3b8', fontStyle: 'italic', marginTop: '4px' }}>Thinking & evaluating geotechnical rulebase...</div>
            </div>
          )}
        </div>

        {/* Chat Input Bar matching st.chat_input */}
        <div style={{ marginTop: '14px', display: 'flex', gap: '10px' }}>
          <input
            type="text"
            value={userInput}
            onChange={(e) => setUserInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendPrompt()}
            placeholder="Ask TALUS AI a question or command (e.g. 'Why is S4 risky?', 'Go to Worker Safety & Risk Zones')..."
            className="st-input"
            style={{ padding: '12px 16px', fontSize: '0.88rem' }}
          />
          <button
            onClick={() => handleSendPrompt()}
            className="st-btn st-btn-cyan"
            style={{ padding: '12px 20px', whiteSpace: 'nowrap' }}
          >
            Send
          </button>
        </div>

      </div>

    </div>
  );
}
