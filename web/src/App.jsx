import React, { useState, useEffect } from 'react';
import { api } from './services/api';
import CommandCenter from './components/CommandCenter';
import SectorAnalysis from './components/SectorAnalysis';
import HazardSimulator from './components/HazardSimulator';
import WorkerSafety from './components/WorkerSafety';
import VisionYolo from './components/VisionYolo';
import AdaptiveML from './components/AdaptiveML';
import EmergencyTARP from './components/EmergencyTARP';
import EnterprisePages from './components/EnterprisePages';
import {
  Activity, AlertTriangle, BarChart3, Bell, Box, ChevronDown, CircleUserRound,
  Database, FileText, Gauge, HelpCircle, Layers3, Menu, Mountain, Search,
  Settings, ShieldCheck, Sun, BrainCircuit
} from 'lucide-react';

export default function App() {
  const [entered, setEntered] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [selectedModule, setSelectedModule] = useState("Executive Overview");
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
    <>
      {!entered ? (
        <LandingPage onEnter={() => setEntered(true)} onAuth={() => setShowAuth(true)} />
      ) : (
        <ApplicationShell
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          selectedModule={selectedModule}
          setSelectedModule={setSelectedModule}
          sectors={sectors}
          activeAlerts={activeAlerts}
          connected={connected}
          highestAlertLevel={highestAlertLevel}
          targetSector={targetSector}
          setTargetSector={setTargetSector}
          refreshTelemetry={refreshTelemetry}
          handleRunDemo={handleRunDemo}
        />
      )}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onDemo={() => { setShowAuth(false); setEntered(true); }} />}
      {toastMessage && <div className="toast"><AlertTriangle size={16} />{toastMessage}</div>}
    </>
  );
}
