import React, { useState, useEffect } from 'react';
import { api } from './services/api';
import Sidebar from './components/Sidebar';
import StreamlitHeader from './components/StreamlitHeader';
import CommandCenter from './components/CommandCenter';
import SectorAnalysis from './components/SectorAnalysis';
import HazardSimulator from './components/HazardSimulator';
import WorkerSafety from './components/WorkerSafety';
import VisionYolo from './components/VisionYolo';
import AdaptiveML from './components/AdaptiveML';
import EmergencyTARP from './components/EmergencyTARP';

export default function App() {
  const [selectedModule, setSelectedModule] = useState("Command Center");
  const [targetSector, setTargetSector] = useState("S4");
  const [sectors, setSectors] = useState([]);
  const [activeAlerts, setActiveAlerts] = useState([]);
  const [workersDanger, setWorkersDanger] = useState([]);
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [language, setLanguage] = useState("en-IN");
  const [toastMessage, setToastMessage] = useState("");

  const refreshTelemetry = async () => {
    try {
      const [healthRes, overviewRes, alertsRes, workersRes] = await Promise.allSettled([
        api.getHealth(),
        api.getMineOverview(),
        api.getActiveAlerts(),
        api.getWorkersStatus()
      ]);

      if (healthRes.status === 'fulfilled' && healthRes.value.status === 'healthy') {
        setConnected(true);
      } else {
        setConnected(false);
      }

      if (overviewRes.status === 'fulfilled') {
        setSectors(overviewRes.value.sectors || []);
      }

      if (alertsRes.status === 'fulfilled') {
        setActiveAlerts(alertsRes.value.alerts || []);
      }

      if (workersRes.status === 'fulfilled') {
        setWorkersDanger(workersRes.value.danger_workers || []);
      }
    } catch (e) {
      setConnected(false);
    }
  };

  useEffect(() => {
    refreshTelemetry();
    const interval = setInterval(refreshTelemetry, 5000);
    return () => clearInterval(interval);
  }, []);

  const highestAlertLevel = activeAlerts.reduce((max, a) => Math.max(max, parseInt(a.level) || 0), 0);

  // Play Siren Audio & show toast
  const triggerSirenAlarm = () => {
    setToastMessage("🚨 EMERGENCY LEVEL 3 EVACUATION SIREN BROADCAST ACTIVE");
    setTimeout(() => setToastMessage(""), 5000);

    if (soundEnabled) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          gain.gain.value = 0.45;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.frequency.setValueAtTime(450, ctx.currentTime);
          osc.frequency.linearRampToValueAtTime(950, ctx.currentTime + 1.2);
          osc.start(ctx.currentTime);
          osc.stop(ctx.currentTime + 1.2);
        }
      } catch (e) {}
    }
  };

  const handleRunDemo = async () => {
    try {
      const res = await api.triggerCriticalDemo();
      setToastMessage("Sector S4 escalated to Critical! FoS=" + (res.prediction?.factor_of_safety?.toFixed(2) || "0.78"));
      setTimeout(() => setToastMessage(""), 6000);
      refreshTelemetry();
      setSelectedModule("Emergency & TARP");
    } catch (e) {
      alert(`Demo failed: ${e.message}`);
    }
  };

  const handleNavigateToSector = (secId) => {
    setTargetSector(secId);
    setSelectedModule("Sector Analysis");
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'radial-gradient(circle at 12% 5%, #0f1a30 0%, #070b14 45%, #030509 100%)', color: '#f8fafc' }}>
      
      {/* Streamlit Sidebar */}
      <Sidebar
        selectedModule={selectedModule}
        onSelectModule={setSelectedModule}
        onRunDemo={handleRunDemo}
      />

      {/* Main Content Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        
        {/* Mission Control Header */}
        <StreamlitHeader
          connected={connected}
          tarpLevel={highestAlertLevel}
          soundEnabled={soundEnabled}
          setSoundEnabled={setSoundEnabled}
          language={language}
          setLanguage={setLanguage}
          onTriggerSiren={triggerSirenAlarm}
        />

        {/* Toast Alert popup if triggered */}
        {toastMessage && (
          <div style={{ 
            background: 'rgba(255, 23, 68, 0.95)', 
            color: '#ffffff', 
            padding: '12px 20px', 
            margin: '12px 28px 0 28px', 
            borderRadius: '8px', 
            fontWeight: 'bold', 
            fontSize: '0.88rem',
            boxShadow: '0 4px 20px rgba(255,23,68,0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Module Content */}
        <main style={{ 
          maxWidth: '1580px', 
          width: '100%', 
          margin: '0 auto', 
          padding: '24px 28px 40px 28px',
          flex: 1
        }}>
          {selectedModule === "Command Center" && (
            <CommandCenter
              sectors={sectors}
              activeAlerts={activeAlerts}
              workersDanger={workersDanger}
              tarpLevel={highestAlertLevel}
              onNavigateToSector={handleNavigateToSector}
            />
          )}

          {selectedModule === "Sector Analysis" && (
            <SectorAnalysis
              initialSector={targetSector}
              sectors={sectors}
            />
          )}

          {selectedModule === "3D Hazard Simulator" && (
            <HazardSimulator
              soundEnabled={soundEnabled}
            />
          )}

          {selectedModule === "Worker Safety & Risk Zones" && (
            <WorkerSafety />
          )}

          {selectedModule === "AI Vision & YOLO" && (
            <VisionYolo />
          )}

          {selectedModule === "Adaptive ML & TTA" && (
            <AdaptiveML />
          )}

          {selectedModule === "Emergency & TARP" && (
            <EmergencyTARP
              sectors={sectors}
              activeAlerts={activeAlerts}
              onRefreshAlerts={refreshTelemetry}
              onNavigateToModule={setSelectedModule}
            />
          )}

          {/* Streamlit Mandatory Disclaimer Footer */}
          <footer style={{ 
            borderTop: '1px solid rgba(0,242,254,0.15)', 
            paddingTop: '16px', 
            marginTop: '36px', 
            color: '#64748b', 
            fontSize: '0.78rem', 
            textAlign: 'center' 
          }}>
            <b>DISCLAIMER:</b> TALUS is an academic prototype decision-support system built for demonstration with synthetic telemetry.
            It does not constitute certified geotechnical engineering consulting. All operational mine safety mandates require certified professional review.
          </footer>
        </main>

      </div>

    </div>
  );
}
