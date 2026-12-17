import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, Activity, Cpu, Volume2, VolumeX, AlertTriangle, 
  Clock, Database, Radio, CheckCircle, RefreshCw
} from 'lucide-react';

export default function TopBar({ 
  health, 
  systemDetail, 
  modelInfo, 
  activeAlerts = [], 
  onTriggerEmergency,
  audioMuted,
  setAudioMuted,
  onRefresh
}) {
  const [timeStr, setTimeStr] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(now.toLocaleTimeString('en-US', { hour12: false }) + ' UTC+' + ((-now.getTimezoneOffset() / 60 >= 0 ? '+' : '') + (-now.getTimezoneOffset() / 60)));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const highestAlertLevel = activeAlerts.reduce((max, a) => Math.max(max, a.level || 0), 0);

  return (
    <header className="sticky top-0 z-50 w-full px-6 py-3 bg-[#070b14]/85 backdrop-blur-xl border-b border-cyan-500/20 shadow-[0_4px_30px_rgba(0,0,0,0.5)]">
      <div className="max-w-[1720px] mx-auto flex items-center justify-between gap-4">
        
        {/* Left: Brand Identity */}
        <div className="flex items-center gap-4">
          <div className="relative flex items-center justify-center w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-500/20 to-purple-500/20 border border-cyan-400/40 shadow-[0_0_15px_rgba(0,242,254,0.3)]">
            <span className="font-display font-black text-xl text-cyan-400">T</span>
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping" />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display font-bold text-lg tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-teal-200 to-indigo-300">
                TALUS
              </h1>
              <span className="font-mono text-[10px] tracking-widest px-2 py-0.5 rounded bg-cyan-950/70 text-cyan-300 border border-cyan-500/30">
                V3.0.0 HIGH-PERFORMANCE
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-400 hidden sm:block">
              Autonomous Mine Slope Risk Intelligence & Physics Engine
            </p>
          </div>
        </div>

        {/* Center: System Telemetry Status & Threat Matrix */}
        <div className="hidden lg:flex items-center gap-3 font-mono text-xs">
          {/* Health Pill */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-cyan-500/20">
            <Activity className={`w-3.5 h-3.5 ${health?.status === 'healthy' ? 'text-emerald-400 animate-pulse' : 'text-rose-400'}`} />
            <span className="text-slate-400">API:</span>
            <span className={health?.status === 'healthy' ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
              {health?.status === 'healthy' ? 'ONLINE (0.00ms)' : 'CONNECTING'}
            </span>
          </div>

          {/* Model Pill */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-purple-500/20">
            <Cpu className="w-3.5 h-3.5 text-purple-400" />
            <span className="text-slate-400">MODEL:</span>
            <span className="text-purple-300 font-semibold">
              {modelInfo?.selected_model || 'Support Vector Machine'}
            </span>
          </div>

          {/* Threat Level */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all ${
            highestAlertLevel === 3 
              ? 'bg-rose-950/80 border-rose-500/80 text-rose-300 shadow-[0_0_20px_rgba(255,23,68,0.4)] animate-pulse'
              : highestAlertLevel === 2
              ? 'bg-amber-950/80 border-amber-500/60 text-amber-300'
              : highestAlertLevel === 1
              ? 'bg-blue-950/80 border-blue-500/60 text-blue-300'
              : 'bg-emerald-950/60 border-emerald-500/30 text-emerald-300'
          }`}>
            <ShieldAlert className="w-4 h-4" />
            <span className="font-semibold">TARP LEVEL {highestAlertLevel}:</span>
            <span className="uppercase text-[11px]">
              {highestAlertLevel === 3 ? 'CRITICAL EVACUATION' : highestAlertLevel === 2 ? 'ALERT ELEVATED' : highestAlertLevel === 1 ? 'ADVISORY' : 'NORMAL (GREEN)'}
            </span>
          </div>
        </div>

        {/* Right: Actions, Clock & Emergency Trigger */}
        <div className="flex items-center gap-3">
          {/* Clock */}
          <div className="hidden md:flex items-center gap-1.5 font-mono text-xs text-slate-400 bg-slate-900/80 px-2.5 py-1.5 rounded-lg border border-white/5">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            <span>{timeStr}</span>
          </div>

          {/* Audio Siren Mute Toggle */}
          <button
            onClick={() => setAudioMuted(!audioMuted)}
            className={`p-2 rounded-lg border font-mono text-xs transition ${
              audioMuted 
                ? 'bg-slate-900 text-slate-500 border-white/10' 
                : 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50 shadow-[0_0_12px_rgba(0,242,254,0.25)]'
            }`}
            title={audioMuted ? 'Audio Siren Muted' : 'Audio Siren Active'}
          >
            {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
          </button>

          {/* Refresh button */}
          <button
            onClick={onRefresh}
            className="p-2 rounded-lg border border-white/10 bg-slate-900 hover:bg-slate-800 text-slate-300 transition"
            title="Refresh All Telemetry"
          >
            <RefreshCw className="w-4 h-4 text-slate-400 hover:text-cyan-300" />
          </button>

          {/* Severe S4 Critical Demo Button */}
          <button
            onClick={onTriggerEmergency}
            className="px-3.5 py-1.5 rounded-lg border border-rose-500/70 bg-gradient-to-r from-rose-600/30 to-red-700/20 hover:from-rose-600 hover:to-red-600 text-rose-200 hover:text-white font-mono text-xs font-semibold tracking-wider flex items-center gap-1.5 transition shadow-[0_0_15px_rgba(255,23,68,0.25)] active:scale-95"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 group-hover:text-white" />
            <span className="hidden sm:inline">DEMO DRILL (S4)</span>
          </button>
        </div>

      </div>
    </header>
  );
}
