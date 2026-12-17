import React from 'react';
import { 
  LayoutDashboard, Activity, Waves, Users, Eye, 
  Sparkles, ShieldAlert, AlertCircle 
} from 'lucide-react';

const MODULES = [
  { id: 'command', label: 'Command Center', icon: LayoutDashboard, desc: '3D Pit & KPI Specs' },
  { id: 'sector', label: 'Sector Analysis', icon: Activity, desc: 'Physics, FoS & PDF' },
  { id: 'simulator', label: 'Hazard Simulator', icon: Waves, desc: 'Dynamic Pit Failures' },
  { id: 'workers', label: 'Worker Radar', icon: Users, desc: 'Live GPS & Danger Zones' },
  { id: 'vision', label: 'Vision & YOLO', icon: Eye, desc: 'YOLOv8 & Rock Lab' },
  { id: 'tta', label: 'Adaptive ML', icon: Sparkles, desc: 'Cross-Mine TTA Drift' },
  { id: 'emergency', label: 'Emergency TARP', icon: ShieldAlert, desc: 'Alerts, Siren & Voice' }
];

export default function Navigation({ activeTab, setActiveTab, activeAlertsCount = 0 }) {
  return (
    <nav className="w-full px-6 py-2.5 bg-slate-950/60 border-b border-white/5 backdrop-blur-md">
      <div className="max-w-[1720px] mx-auto flex items-center justify-between gap-2 overflow-x-auto pb-1 sm:pb-0">
        <div className="flex items-center gap-1.5 md:gap-2">
          {MODULES.map((m) => {
            const Icon = m.icon;
            const isActive = activeTab === m.id;
            const isAlertTab = m.id === 'emergency' && activeAlertsCount > 0;

            return (
              <button
                key={m.id}
                onClick={() => setActiveTab(m.id)}
                className={`group relative px-3.5 py-2 rounded-lg font-mono text-xs font-medium tracking-wide flex items-center gap-2.5 transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 text-cyan-300 border border-cyan-400/40 shadow-[0_0_15px_rgba(0,242,254,0.25)]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 transition ${isActive ? 'text-cyan-400' : 'text-slate-500 group-hover:text-slate-300'}`} />
                <span>{m.label}</span>

                {/* Badge for emergency alerts */}
                {isAlertTab && (
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white font-bold text-[10px] animate-pulse">
                    {activeAlertsCount}
                  </span>
                )}

                {/* Active Underline Glow Indicator */}
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-gradient-to-r from-cyan-400 via-emerald-400 to-indigo-400 rounded-full" />
                )}
              </button>
            );
          })}
        </div>

        <div className="hidden xl:flex items-center gap-2 font-mono text-[11px] text-slate-500">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>ZERO-LAG REACT INTERACTIVE STATE</span>
        </div>
      </div>
    </nav>
  );
}
