import MineIntro from './components/MineIntro';
import AdvancedAnalytics from './components/AdvancedAnalytics';
import {role,canWrite} from './services/api';
import {remember} from './services/demo';
import MineWorkspace from './components/MineWorkspace';
import Investigation from './components/Investigation';
import React, { useState, useEffect } from 'react';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { api } from './services/api';
import MineAtlas from './components/MineAtlas';
import './mission.css';
import CommandCenter from './components/CommandCenter';
import SectorIntelligence from './components/SectorIntelligence';
import HazardSimulator from './components/HazardSimulator';
import WorkerSafety from './components/WorkerSafety';
import VisionYolo from './components/VisionYolo';
import AdaptiveML from './components/AdaptiveML';
import EmergencyTARP from './components/EmergencyTARP';
import EnterprisePages from './components/EnterprisePages';
import FloatingAssistant from './components/FloatingAssistant';
import AdminPanel from './components/AdminPanel';
import ResearchWorkspace from './components/ResearchWorkspace';
import TrustControlRoom from './components/TrustControlRoom';
import {
  Activity, AlertTriangle, BarChart3, Bell, Box, ChevronDown, CircleUserRound,
  Database, FileText, Gauge, HelpCircle, Layers3, Menu, Mountain, Search,
  Settings, ShieldCheck, Home, BrainCircuit
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AlertRecord, SectorRecord } from './types';

export default function App() {
  return <BrowserRouter><Application /></BrowserRouter>;
}

const PRIMARY_MODULES = [
  'Mission Control',
  'Digital Mine',
  'Sensor Intelligence',
  'Risk Intelligence',
  'Geological Analysis',
  'Simulation Lab',
  'Historical Analytics',
  'Alerts & History',
  'Reports',
];

const MODULE_ALIASES: Record<string, string> = {
  'executive-overview': 'Mission Control',
  'mine-control-room': 'Mission Control',
  '3d-mine-digital-twin': 'Digital Mine',
  'sector-intelligence': 'Digital Mine',
  'trust-and-sensor-intelligence': 'Sensor Intelligence',
  'data-intelligence': 'Sensor Intelligence',
  'risk-analysis': 'Risk Intelligence',
  'evidence-explorer': 'Risk Intelligence',
  'explainable-ai': 'Risk Intelligence',
  'sector-analysis': 'Risk Intelligence',
  'geological-materials': 'Geological Analysis',
  'ai-vision-and-yolo': 'Geological Analysis',
  'scenario-simulator': 'Simulation Lab',
  'risk-timeline': 'Historical Analytics',
  'advanced-analytics': 'Historical Analytics',
  'alert-centre': 'Alerts & History',
  'alert-center': 'Alerts & History',
  'activity-history': 'Alerts & History',
  'emergency-and-tarp': 'Alerts & History',
  'worker-safety-and-risk-zones': 'Alerts & History',
  'model-performance': 'Research & Validation',
  'ml-rigor': 'Research & Validation',
  'research-documentation': 'Research & Validation',
  'adaptive-ml-and-tta': 'Research & Validation',
  'talus-ai-copilot': 'Mission Control',
};

function moduleSlug(moduleName: string) {
  return moduleName.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function moduleFromPath(pathname: string) {
  const slug = pathname.split('/').filter(Boolean).slice(1).join('/');
  return PRIMARY_MODULES.find((moduleName) => moduleSlug(moduleName) === slug)
    || MODULE_ALIASES[slug]
    || (slug === 'research-and-validation' ? 'Research & Validation' : null)
    || (slug === 'settings' ? 'Settings' : null)
    || (slug === 'system-health' ? 'System Health' : null)
    || (slug === 'user-management' ? 'User Management' : null)
    || null;
}

function Application() {
  const location = useLocation();
  useEffect(()=>{window.scrollTo(0,0)},[location.pathname]);
  const navigate = useNavigate();
  const entered = location.pathname.startsWith('/app');
  const selectedModule = moduleFromPath(location.pathname) || 'Mission Control';
  const setSelectedModule = (moduleName: string) => navigate(`/app/${moduleSlug(moduleName)}`);
  const [showAuth, setShowAuth] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [targetSector, setTargetSector] = useState("S4");
  const [sectors, setSectors] = useState<SectorRecord[]>([]);
  const [alertsReady, setAlertsReady] = useState(false);
  const [activeAlerts, setActiveAlerts] = useState<AlertRecord[]>([]);
  const [workersDanger, setWorkersDanger] = useState([]);
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [language, setLanguage] = useState("en-IN");
  const [toastMessage, setToastMessage] = useState("");

  useEffect(() => {
    const pathSlug = location.pathname.split('/').filter(Boolean).slice(1).join('/');
    if (pathSlug && moduleSlug(selectedModule) !== pathSlug) {
      navigate(`/app/${moduleSlug(selectedModule)}`, { replace: true });
    }
  }, [location.pathname, navigate, selectedModule]);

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

      setAlertsReady(alertsRes.status === 'fulfilled' && Array.isArray(alertsRes.value.alerts));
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

  const highestAlertLevel = activeAlerts.reduce((max, alert) => Math.max(max, Number(alert.level) || 0), 0);

  // Play Siren Audio & show toast
  const triggerSirenAlarm = () => {
    setToastMessage("🚨 EMERGENCY LEVEL 3 EVACUATION SIREN BROADCAST ACTIVE");
    setTimeout(() => setToastMessage(""), 5000);

    if (soundEnabled) {
      try {
        if (window.AudioContext) {
          const ctx = new window.AudioContext();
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
      setTargetSector('S4');
      if(!canWrite()){
        remember('drills',{sector:'S4',level:3,reason:'Severe S4 demo'});
        setSelectedModule('Alerts & History');setToastMessage('S4 drill saved locally. No notification sent.');
        setTimeout(()=>setToastMessage(''),5000);return;
      }
      const res = await api.triggerCriticalDemo();
      setToastMessage("Sector S4 escalated to Critical! FoS=" + (res.prediction?.factor_of_safety?.toFixed(2) || "0.78"));
      setTimeout(() => setToastMessage(""), 6000);
      refreshTelemetry();
      setSelectedModule("Alerts & History");
    } catch (e) {
      alert(`Demo failed: ${e.message}`);
    }
  };

  const handleNavigateToSector = (secId) => {
    setTargetSector(secId);
    setSelectedModule("Risk Intelligence");
  };

  return (
    <>
      {!entered ? (
        <LandingPage onEnter={() => navigate('/app/mission-control')} onAuth={() => setShowAuth(true)} />
      ) : (
        <ApplicationShell
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          selectedModule={selectedModule}
          setSelectedModule={setSelectedModule}
          sectors={sectors}
          activeAlerts={activeAlerts}
          alertsReady={alertsReady}
          connected={connected}
          highestAlertLevel={highestAlertLevel}
          targetSector={targetSector}
          setTargetSector={setTargetSector}
          refreshTelemetry={refreshTelemetry}
          handleRunDemo={handleRunDemo}
        />
      )}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onDemo={() => { setShowAuth(false); navigate('/app/mission-control'); }} />}
      {toastMessage && <div className="toast"><AlertTriangle size={16} />{toastMessage}</div>}
    </>
  );
}

function LandingPage({ onEnter, onAuth }: { onEnter: () => void; onAuth: () => void }) {
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  return (
    <div className="landing">
      <header className="landing-nav">
        <button className="brand" onClick={() => scrollTo('overview')}><span className="brand-mark"><Mountain size={18} /></span><span>TALUS</span></button>
        <nav>
          <button onClick={() => scrollTo('overview')}>Overview</button>
          <button onClick={() => scrollTo('technology')}>Technology</button>
          <button onClick={() => scrollTo('capabilities')}>Capabilities</button>
          <button onClick={() => scrollTo('research')}>Research</button>
          <button onClick={() => scrollTo('about')}>About</button>
        </nav>
        <div className="landing-actions">
          <button className="text-btn" onClick={onAuth}>Sign In</button>
          <button className="primary-btn" onClick={onEnter}>Launch Demo</button>
        </div>
      </header>

      <main>
        <section className="hero" id="overview">
          <div className="hero-grid" />
          <div className="hero-copy">
            <span className="eyebrow"><span className="status-dot" /> SYNTHETIC DEMONSTRATION PLATFORM</span>
            <h1>Read the risks<br /><em>beneath the surface.</em></h1>
            <p>Explore open-pit slopes in 3D, compare stability estimates with AI predictions, and trace each result back to the data.</p>
            <div className="hero-actions">
              <button className="primary-btn" onClick={onEnter}>Launch Control Room <span>→</span></button>
              <button className="secondary-btn" onClick={() => scrollTo('technology')}>Explore Technology</button>

            </div>
            <div className="hero-proof">
              <div><strong>10</strong><span>Mining sectors</span></div>
              <div><strong>1,200</strong><span>Synthetic records</span></div>
              <div><strong>84.17%</strong><span>Held-out accuracy</span></div>
            </div>
          </div>
          <MineIntro />
        </section>

        <section className="landing-section" id="technology">
          <span className="eyebrow">INTEGRATED INTELLIGENCE</span>
          <h2>Physics at the core.<br />Evidence in every decision.</h2>
          <div className="feature-grid">
            {[
              ['01', 'Physics-informed assessment', 'Closed-form Factor of Safety screening combines geotechnical inputs with machine-learning risk assessment.'],
              ['02', 'Explainable predictions', 'Local contributions and separate research SHAP artifacts make model behavior inspectable.'],
              ['03', 'Evidence-grounded Copilot', 'The offline assistant retrieves actual sector evidence and distinguishes rule-based output from LLM behavior.'],
            ].map(([num, title, text]) => (
              <article key={num}><span>{num}</span><h3>{title}</h3><p>{text}</p></article>
            ))}
          </div>
        </section>

        <section className="landing-section compact" id="capabilities">
          <div><span className="eyebrow">CONTROL ROOM</span><h2>From telemetry to engineering review.</h2></div>
          <button className="secondary-btn" onClick={onEnter}>Open the control room</button>
        </section>

        <section className="landing-section research-band" id="research">
          <span className="eyebrow">MODEL EVALUATION</span>
          <div className="research-grid">
            <div><strong>Support Vector Machine</strong><span>Selected serving model</span></div>
            <div><strong>84.17%</strong><span>Held-out accuracy</span></div>
            <div><strong>79.40%</strong><span>Macro F1</span></div>
            <div><strong>96.68%</strong><span>Macro OVR ROC-AUC</span></div>
          </div>
          <p>Offline evaluation on synthetic data does not establish real-world mine-site reliability. The separate research Random Forest is not the serving model.</p>
        </section>

        <section className="landing-section" id="about">
          <h2>A research and decision-support prototype.</h2>
          <p>TALUS does not provide certified geotechnical validation or autonomous safety decisions. Operational mine-safety decisions require qualified human review.</p>
        </section>
      </main>
      <footer className="landing-footer"><div className="brand"><span className="brand-mark"><Mountain size={18} /></span><span>TALUS</span></div><span>Physics-Informed Mine Slope Risk Intelligence</span></footer>
    </div>
  );
}

function AuthModal({ onClose, onDemo }: { onClose: () => void; onDemo: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const login = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.login(username, password);
      onDemo();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="auth-modal" onSubmit={login}>
        <button type="button" className="modal-close" onClick={onClose}>×</button>
        <span className="eyebrow">SECURE WORKSPACE</span>
        <h2>Sign in to TALUS</h2>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="auth-error">{error}</div>}
        <button className="primary-btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" className="secondary-btn" onClick={onDemo}>Continue without registration</button>
      </form>
    </div>
  );
}

function ApplicationShell({ alertsReady, collapsed, setCollapsed, selectedModule, setSelectedModule, sectors, activeAlerts, connected, highestAlertLevel, targetSector, setTargetSector, refreshTelemetry, handleRunDemo }: {
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  selectedModule: string;
  setSelectedModule: (moduleName: string) => void;
  sectors: SectorRecord[];
  activeAlerts: AlertRecord[];
  connected: boolean;
  alertsReady: boolean;
  highestAlertLevel: number;
  targetSector: string;
  setTargetSector: React.Dispatch<React.SetStateAction<string>>;
  refreshTelemetry: () => Promise<void>;
  handleRunDemo: () => Promise<void>;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const groups: Array<{ title: string; items: Array<[string, LucideIcon]> }> = [
    {
      title: 'Primary',
      items: [
        ['Mission Control', Gauge],
        ['Digital Mine', Box],
        ['Sensor Intelligence', ShieldCheck],
        ['Risk Intelligence', AlertTriangle],
        ['Geological Analysis', Layers3],
        ['Simulation Lab', BarChart3],
        ['Historical Analytics', Activity],
        ['Alerts & History', Bell],
        ['Reports', FileText],
      ],
    },
    {
      title: 'Secondary',
      items: [['Research & Validation', BrainCircuit]],
    },
  ];
  const navigate = (name: string, sector?: string) => {
    if (sector) setTargetSector(sector);
    setSelectedModule(name);
  };
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = [
    ...sectors.map(s => ({ label: s.sector_id, open: () => navigate('Sector Intelligence', s.sector_id) })),
    ...groups.flatMap(group => group.items.map(([label]) => ({ label, open: () => navigate(label) })))
  ].filter(item => item.label.toLowerCase().includes(term)).slice(0, 6);
  const renderPage = () => {
    if(selectedModule==='Historical Analytics') return <AdvancedAnalytics sectors={sectors} go={navigate}/>;
    const s=sectors.find(row=>row.sector_id===targetSector);
    if (selectedModule === 'Risk Intelligence')
      return <Investigation key={targetSector+selectedModule} s={s} evidence={true} go={navigate}/>;
    if (selectedModule === 'Digital Mine')
      return <MineWorkspace twin={true} sectors={sectors} id={targetSector} select={setTargetSector} go={navigate} alerts={alertsReady?activeAlerts:null} refresh={refreshTelemetry}/>;

    if (selectedModule === 'Mission Control') return <CommandCenter alertsReady={alertsReady} sectors={sectors} activeAlerts={activeAlerts} onNavigateToSector={(id) => navigate('Digital Mine', id)} />;
    if (selectedModule === 'Sensor Intelligence') return <TrustControlRoom sectorId={targetSector} sectors={sectors} onSelectSector={setTargetSector} />;
    if (selectedModule === 'Simulation Lab') return <HazardSimulator soundEnabled={true} />;
    if (selectedModule === 'Geological Analysis') return <VisionYolo />;
    if (selectedModule === 'Alerts & History') return <EmergencyTARP targetSector={targetSector} setTargetSector={setTargetSector} sectors={sectors} activeAlerts={activeAlerts} onRefreshAlerts={refreshTelemetry} onNavigateToModule={setSelectedModule} />;
    if (selectedModule === 'System Health') return <AdminPanel mode="health" />;
    if (selectedModule === 'User Management') return <AdminPanel mode="users" />;
    if (selectedModule === 'Research & Validation') return <ResearchWorkspace />;
    return <EnterprisePages page={selectedModule} sectors={sectors} onNavigate={navigate} />;
  };
  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''}`}>
      <aside className="app-sidebar">
        <button className="brand app-brand" onClick={() => navigate('Mission Control')}><span className="brand-mark"><Mountain size={18} /></span>{!collapsed && <span>TALUS</span>}</button>
        <button className="collapse-btn" onClick={() => setCollapsed(!collapsed)}><Menu size={18} /></button>
        <nav className="side-nav">
          {groups.map(group => (
            <div className="nav-group" key={group.title}>
              {!collapsed && <span>{group.title}</span>}
              {group.items.map(([name, Icon]) => (
                <button key={name} className={selectedModule === name ? 'active' : ''} aria-label={name} title={name} onClick={() => navigate(name)}>
                  <Icon size={17} /><span>{name}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="breadcrumb"><span>TALUS</span><span>/</span><strong>{selectedModule}</strong></div>
          <div className="top-actions">
            <div className="global-search" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setQuery('');
            }} onKeyDown={event => {
              if (event.key === 'Escape') setQuery('');
            }}>
              <Search size={15} />
              <input aria-label="Find sector or page" placeholder="Find sector or page…" value={query}
                onChange={event => setQuery(event.target.value)}
                onKeyDown={event => {
                  if (term && event.key === 'Enter' && matches.length) {
                    matches[0].open();
                    setQuery('');
                  }
                }} />
              {term && <div className="match-list">
                {!matches.length && <p>No sectors or pages found</p>}
                {matches.map(item => <button key={item.label} onClick={() => {
                  item.open();
                  setQuery('');
                }}>{item.label}</button>)}
              </div>}
            </div>
            <div className="sector-select"><Layers3 size={15} /><select aria-label="Selected sector" value={targetSector} onChange={(e) => setTargetSector(e.target.value)}>{sectors.map(s => <option key={s.sector_id}>{s.sector_id}</option>)}</select></div>
            <div className={`health ${connected ? '' : 'offline'}`}><span className="status-dot" />{connected ? 'System healthy' : 'Backend unavailable'}</div>
            <a className="icon-btn" href="/" aria-label="TALUS home"><Home size={17} /></a>
            <button className="icon-btn" aria-label="Alerts and history" onClick={() => navigate('Alerts & History')}><Bell size={17} />{alertsReady && activeAlerts.length > 0 && <span className="notification-dot">{activeAlerts.length}</span>}</button>
            <div className="profile-menu">
              <button className="profile-btn" onClick={() => setProfileOpen((current) => !current)} aria-expanded={profileOpen}>
                <CircleUserRound size={18} /><span>{role}</span><ChevronDown size={14} />
              </button>
              {profileOpen && (
                <div className="profile-dropdown">
                  <button onClick={() => { navigate('Settings'); setProfileOpen(false); }}>Settings</button>
                  <button onClick={() => { navigate('System Health'); setProfileOpen(false); }}>System Health</button>
                  <button onClick={() => { navigate('User Management'); setProfileOpen(false); }}>User Management</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="app-content mx-auto w-full">
          {selectedModule === 'Mission Control' && (
            <section className="mission-strip">
              <div>
                <span className="eyebrow">MINE OPERATIONS / SYNTHETIC DATA</span>
                <h1>Explore the open pit</h1>
                <p>Select a sector in the 3D model to inspect its slope and review the evidence behind its risk score.</p>
                <div className="mission-links">
                  <button className="primary-btn" onClick={() => navigate('Digital Mine')}>Open 3D mine →</button>
                  <button className="secondary-btn" onClick={() => navigate('Sensor Intelligence')}>Trust & fault simulator</button>
                  <button className="secondary-btn" onClick={() => navigate('Risk Intelligence')}>View evidence</button>
                  <button className="secondary-btn" onClick={() => navigate('Simulation Lab')}>Simulate changes</button>
                </div>
              </div>
              <MineAtlas />
            </section>
          )}
          {renderPage()}
          <footer className="app-footer">TALUS academic prototype · Synthetic telemetry · Qualified human review required</footer>
        </main>
      </div>
      <FloatingAssistant sectorId={targetSector} onNavigate={setSelectedModule} />
    </div>
  );
}
