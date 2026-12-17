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
  const [alertSearch, setAlertSearch] = useState('');
  const [alertStatus, setAlertStatus] = useState('ALL');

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
      setAlertSuccess(`Recorded server test alert #${res.alert?.id || 'TEST'} for Sector ${targetSector}. No external notification was sent.`);
      setTimeout(() => setAlertSuccess(""), 6000);
      onRefreshAlerts();
    } catch (e) {
      setAlertSuccess(`Could not record alert: ${e.message}`);
    }
  };

  const handleAlertAction = async (alertId, action) => {
    try {
      if (action === 'acknowledge') await api.acknowledgeAlert(alertId);
      if (action === 'review') await api.markAlertUnderReview(alertId);
      if (action === 'resolve') await api.resolveAlert(alertId);
      const response = await api.getAlertsHistory();
      setHistoryAlerts(response.alerts || []);
      onRefreshAlerts();
      setAlertSuccess(`Alert #${alertId} updated.`);
    } catch (e) {
      setAlertSuccess(`Could not update alert: ${e.message}`);
    }
  };

  const visibleAlerts = historyAlerts.filter((alert) => {
    const status = alert.status || 'ACTIVE';
    const matchesStatus = alertStatus === 'ALL'
      || (alertStatus === 'OPEN' && status === 'ACTIVE')
      || status === alertStatus;
    const haystack = `${alert.id} ${alert.sector || alert.sector_id || ''} ${alert.reason || ''}`.toLowerCase();
    return matchesStatus && haystack.includes(alertSearch.toLowerCase());
  });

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

          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            <input
              value={alertSearch}
              onChange={(e) => setAlertSearch(e.target.value)}
              className="st-input"
              placeholder="Search alert ID, sector or evidence"
              aria-label="Search server alerts"
            />
            <select
              value={alertStatus}
              onChange={(e) => setAlertStatus(e.target.value)}
              className="st-select"
              aria-label="Filter alert status"
            >
              {['ALL','OPEN','ACKNOWLEDGED','UNDER_REVIEW','RESOLVED'].map((status) => (
                <option key={status} value={status}>{status.replace('_',' ')}</option>
              ))}
            </select>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="st-dataframe">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Sector</th>
                  <th>Level</th>
                  <th>Status</th>
                  <th>Reason</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {historyAlerts.length > 0 ? (
                  visibleAlerts.slice(0, 12).map((a, i) => (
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
                      <td>
                        {canWrite() && a.status !== 'RESOLVED' && (
                          <button
                            type="button"
                            className="st-btn"
                            onClick={() => handleAlertAction(
                              a.id,
                              a.status === 'ACTIVE' ? 'acknowledge' : a.status === 'ACKNOWLEDGED' ? 'review' : 'resolve'
                            )}
                          >
                            {a.status === 'ACTIVE' ? 'Acknowledge' : a.status === 'ACKNOWLEDGED' ? 'Under Review' : 'Resolve'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: '#64748b' }}>
                      No prior alerts logged.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

    </div>
  );
}
