import React, { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';

const SCEN_MAP = {
  "Heavy Rainfall (Downpour & Bench Slump)": "rainfall",
  "Production Blasting (Detonation Shockwave & Rockfall)": "blasting",
  "Accelerating Creep (Tension Crevasse Cracking)": "deformation",
  "Crest Surcharge (Excavator Overload)": "equipment",
  "Groundwater Liquefaction (Artesian Gush)": "groundwater",
  "Controlled Severe S4 Synthetic Drill": "s4_drill",
  "Stable Baseline Benchmark": "baseline"
};

export default function HazardSimulator({ soundEnabled = true }) {
  const [chosenLabel, setChosenLabel] = useState("Heavy Rainfall (Downpour & Bench Slump)");
  const scenKey = SCEN_MAP[chosenLabel] || "rainfall";

  const containerRef = useRef(null);
  const [isRunning, setIsRunning] = useState(true);
  const [soundOn, setSoundOn] = useState(soundEnabled);
  const [fosDisplay, setFosDisplay] = useState("1.42");
  const [hudMetric, setHudMetric] = useState("Initializing telemetry stream...");

  const simTimeRef = useRef(0);
  const audioCtxRef = useRef(null);

  // Synchronize sound toggle
  useEffect(() => {
    setSoundOn(soundEnabled);
  }, [soundEnabled]);

  // Audio setup matching Streamlit
  const initAudio = () => {
    if (!soundOn) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx || audioCtxRef.current) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      if (scenKey === "rainfall") {
        const bufferSize = ctx.sampleRate * 2;
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
        const noiseNode = ctx.createBufferSource();
        noiseNode.buffer = noiseBuffer;
        noiseNode.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1100;
        filter.Q.value = 1.3;
        const gain = ctx.createGain();
        gain.gain.value = 0.22;
        noiseNode.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noiseNode.start();
      } else if (scenKey === "blasting") {
        const triggerBlast = () => {
          if (!soundOn || !audioCtxRef.current) return;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.frequency.setValueAtTime(70, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(16, ctx.currentTime + 1.2);
          gain.gain.setValueAtTime(0.5, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.2);
          osc.start(ctx.currentTime);
          osc.stop(ctx.currentTime + 1.2);
        };
        const blastInterval = setInterval(triggerBlast, 3200);
        triggerBlast();
        return () => clearInterval(blastInterval);
      }
    } catch (e) {}
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const width = containerRef.current.clientWidth;
    const height = 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b14);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(34, 22, 38);
    camera.lookAt(0, 6, 0);

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {antialias:true});
    const renderer = context ? new THREE.WebGLRenderer({canvas,context}) : null;
    if (!renderer) {
      canvas.width=width;
      canvas.height=height;
      canvas.setAttribute('aria-label','Schematic cross-section · simulated readings');
      containerRef.current.replaceChildren(canvas);
    }
    if (renderer) {
    renderer.setSize(width, height);
    containerRef.current.replaceChildren(renderer.domElement);
    }
    const pen = renderer ? null : canvas.getContext('2d');

    const ambient = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambient);
    const dirLight = new THREE.DirectionalLight(0x00f2fe, 0.9);
    dirLight.position.set(20, 40, 20);
    scene.add(dirLight);

    // Terraced Slope Wedge
    const slopeGeo = new THREE.BoxGeometry(28, 14, 18);
    const slopeMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 });
    const slopeMesh = new THREE.Mesh(slopeGeo, slopeMat);
    slopeMesh.position.set(0, 7, 0);
    scene.add(slopeMesh);

    const crestGeo = new THREE.BoxGeometry(14, 4, 18);
    const crestMat = new THREE.MeshStandardMaterial({ color: 0x4a5568, roughness: 0.9 });
    const crestMesh = new THREE.Mesh(crestGeo, crestMat);
    crestMesh.position.set(-7, 16, 0);
    scene.add(crestMesh);

    // Blast expansion fireball sphere
    const blastSphereGeo = new THREE.SphereGeometry(2, 32, 32);
    const blastSphereMat = new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0 });
    const blastSphere = new THREE.Mesh(blastSphereGeo, blastSphereMat);
    blastSphere.position.set(-2, 8, 0);
    if (scenKey === "blasting") scene.add(blastSphere);

    // Excavator on Crest
    const truckGeo = new THREE.BoxGeometry(4, 3, 3);
    const truckMat = new THREE.MeshStandardMaterial({ color: 0xffab00 });
    const truck = new THREE.Mesh(truckGeo, truckMat);
    truck.position.set(-7, 19.5, 0);
    scene.add(truck);

    // Particles
    const pCount = 550;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount * 3; i += 3) {
      pPos[i] = (Math.random() - 0.5) * 44;
      pPos[i + 1] = Math.random() * 32 + 4;
      pPos[i + 2] = (Math.random() - 0.5) * 32;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    let pColor = scenKey === "blasting" ? 0xff1744 : scenKey === "deformation" ? 0xa855f7 : 0x00f2fe;
    const pMat = new THREE.PointsMaterial({ size: 0.45, color: pColor });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Rising water surface plane
    const waterGeo = new THREE.PlaneGeometry(32, 22);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.5 });
    const waterPlane = new THREE.Mesh(waterGeo, waterMat);
    waterPlane.rotation.x = -Math.PI / 2;
    waterPlane.position.set(0, 1.5, 0);
    if (scenKey === "rainfall" || scenKey === "groundwater") scene.add(waterPlane);

    // Animation loop
    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (isRunning) {
        simTimeRef.current += 0.02;
        const simTime = simTimeRef.current;

        const positions = particles.geometry.attributes.position.array;
        for (let i = 1; i < pCount * 3; i += 3) {
          positions[i] -= 0.35;
          if (positions[i] < 0) positions[i] = 32;
        }
        particles.geometry.attributes.position.needsUpdate = true;

        let curFoS = 1.42;
        if (scenKey !== "baseline") curFoS = Math.max(0.68, 1.42 - (simTime * 0.10));
        setFosDisplay(curFoS.toFixed(2));

        if (scenKey === "rainfall") {
          const depth = (35 + (simTime * 8) % 120).toFixed(0);
          const pct = Math.min(100, Math.round(depth / 1.4));
          setHudMetric(`🌧 Water Level: ${pct}% | Rain Depth: ${depth} mm | Phreatic Surge: ${(depth * 0.45).toFixed(1)} m`);
          waterPlane.position.y = 1.5 + (depth * 0.038);
        } else if (scenKey === "blasting") {
          const freq = (24 + Math.sin(simTime * 8) * 6).toFixed(1);
          const ppv = (38 + Math.sin(simTime * 8) * 12).toFixed(1);
          const rad = (120 + Math.sin(simTime * 8) * 18).toFixed(0);
          setHudMetric(`💥 Blast Frequency: ${freq} Hz | PPV: ${ppv} mm/s | Radiation: ${rad} dB | Shockwave: ${(2 + (simTime * 4) % 12).toFixed(1)} m`);
          const scale = 1 + (simTime * 6) % 9;
          blastSphere.scale.set(scale, scale, scale);
          blastSphere.material.opacity = Math.max(0, 0.85 - (scale / 9));
        } else if (scenKey === "deformation") {
          const vel = (12 + (simTime * 5) % 45).toFixed(1);
          setHudMetric(`📐 Creep Velocity: ${vel} mm/day | Tensile Aperture: ${(vel * 0.4).toFixed(1)} cm`);
        } else if (scenKey === "equipment") {
          setHudMetric(`🚜 Surcharge Pressure: 125 kPa | Shear Driving Stress: 258 kPa`);
          truck.position.x = -7 + Math.sin(simTime) * 1.5;
        } else if (scenKey === "groundwater") {
          const pp = (80 + (simTime * 14) % 220).toFixed(0);
          setHudMetric(`💧 Pore Water Pressure: ${pp} kPa | Liquefaction Index Ru: ${(pp / 300).toFixed(2)}`);
          waterPlane.position.y = 1.8 + Math.sin(simTime) * 1.2;
        } else {
          setHudMetric(`✅ Benchmark FoS: 1.42 (Nominal Mining Operations)`);
        }

        camera.position.x = 36 * Math.cos(simTime * 0.12);
        camera.position.z = 36 * Math.sin(simTime * 0.12);
        camera.lookAt(0, 6, 0);
      }
      if (renderer) renderer.render(scene, camera);
      else if(pen){
        pen.fillStyle='#111835';
        pen.fillRect(0,0,width,height);
        for(let i=0;i<8;i++){
          pen.fillStyle=i%2?'#a75b43':'#df895a';
          pen.fillRect(0,165+i*26,width*(.23+i*.095),26);
        }
        if(['rainfall','groundwater'].includes(scenKey)){
          pen.fillStyle='#328fcdaa';
          pen.fillRect(0,365-Math.min(130,simTimeRef.current*12),width,200);
        }
        pen.fillStyle='white';
        pen.fillText('2D cross-section / simulated',16,144);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      renderer?.dispose();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [scenKey, isRunning]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Title & Caption */}
      <div>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
          3D Hazard Simulator & Dedicated Mining Environments
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
          Illustrative scenarios with simulated readings. Values are scripted for demonstration.
        </p>
      </div>

      {/* Select Geotechnical Hazard Scene */}
      <div style={{ maxWidth: '520px' }}>
        <label style={{ fontSize: '0.84rem', fontWeight: 600, color: '#cbd5e1', display: 'block', marginBottom: '6px' }}>
          Select Geotechnical Hazard Simulation Scene
        </label>
        <select
          value={chosenLabel}
          onChange={(e) => {simTimeRef.current=0;setIsRunning(true);setChosenLabel(e.target.value)}}
          className="st-select"
        >
          {Object.keys(SCEN_MAP).map(k => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      </div>

      {/* 4 Technical Gauges */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
        gap: '14px' 
      }}>
        {scenKey === "s4_drill" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Controlled Scenario</div>
              <div className="st-metric-value">Sector S4</div>
              <div className="st-metric-delta danger">Synthetic drill only</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Scripted Factor of Safety</div>
              <div className="st-metric-value" style={{ color: '#ff5252' }}>0.78</div>
              <div className="st-metric-delta danger">Illustrative threshold</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">TARP Drill Level</div>
              <div className="st-metric-value">Level 3</div>
              <div className="st-metric-delta muted">No external notification</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Data Provenance</div>
              <div className="st-metric-value">SYNTHETIC</div>
              <div className="st-metric-delta muted">Not measured telemetry</div>
            </div>
          </>
        )}

        {scenKey === "rainfall" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Water Level %</div>
              <div className="st-metric-value">78%</div>
              <div className="st-metric-delta">+14% infiltration</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Rain Depth Level</div>
              <div className="st-metric-value">112 mm</div>
              <div className="st-metric-delta muted">Torrential storm</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Phreatic Head</div>
              <div className="st-metric-value">46.5 m</div>
              <div className="st-metric-delta">+18 m surge</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Slump Velocity</div>
              <div className="st-metric-value" style={{ color: '#ff1744' }}>24.5 mm/day</div>
              <div className="st-metric-delta danger">Active sliding</div>
            </div>
          </>
        )}

        {scenKey === "blasting" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Blast Frequency</div>
              <div className="st-metric-value">28.4 Hz</div>
              <div className="st-metric-delta muted">Seismic resonance</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Peak Particle Velocity (PPV)</div>
              <div className="st-metric-value" style={{ color: '#ff1744' }}>48.2 mm/s</div>
              <div className="st-metric-delta danger">Exceeds 25 mm/s limit</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Acoustic Radiation</div>
              <div className="st-metric-value">138 dB</div>
              <div className="st-metric-delta muted">Detonation impulse</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Shockwave Radius</div>
              <div className="st-metric-value">18.5 m</div>
              <div className="st-metric-delta danger">Bomb expansion</div>
            </div>
          </>
        )}

        {scenKey === "deformation" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Creep Velocity</div>
              <div className="st-metric-value" style={{ color: '#ff1744' }}>42.0 mm/day</div>
              <div className="st-metric-delta danger">Tertiary acceleration</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Tensile Aperture</div>
              <div className="st-metric-value">18.5 cm</div>
              <div className="st-metric-delta muted">Crevasse widening</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Strain Rate</div>
              <div className="st-metric-value">3.4x10⁻⁴ /hr</div>
              <div className="st-metric-delta muted">Exponential creep</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Failure Time (TTF)</div>
              <div className="st-metric-value" style={{ color: '#ff1744' }}>4.2 hours</div>
              <div className="st-metric-delta danger">Projected collapse</div>
            </div>
          </>
        )}

        {scenKey === "equipment" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Surcharge Load</div>
              <div className="st-metric-value">125 kPa</div>
              <div className="st-metric-delta muted">Heavy CAT excavator</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Shear Driving Stress</div>
              <div className="st-metric-value">258 kPa</div>
              <div className="st-metric-delta danger">+45% surcharge gain</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Berm Crest Sag</div>
              <div className="st-metric-value">32 cm</div>
              <div className="st-metric-delta muted">Plastic deformation</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Toe Bulging</div>
              <div className="st-metric-value" style={{ color: '#ffab00' }}>Detected</div>
              <div className="st-metric-delta muted">Heave warning</div>
            </div>
          </>
        )}

        {scenKey === "groundwater" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Pore Water Pressure</div>
              <div className="st-metric-value" style={{ color: '#ff1744' }}>285 kPa</div>
              <div className="st-metric-delta danger">Severe artesian head</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Pore Pressure Ratio Ru</div>
              <div className="st-metric-value">0.64</div>
              <div className="st-metric-delta danger">Liquefaction threshold</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Effective Normal Stress</div>
              <div className="st-metric-value">62 kPa</div>
              <div className="st-metric-delta danger">-68% reduction</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Artesian Discharge</div>
              <div className="st-metric-value">42 L/sec</div>
              <div className="st-metric-delta muted">Sand boils bubbling</div>
            </div>
          </>
        )}

        {scenKey === "baseline" && (
          <>
            <div className="st-metric">
              <div className="st-metric-label">Design FoS</div>
              <div className="st-metric-value" style={{ color: '#00e676' }}>1.82</div>
              <div className="st-metric-delta">Stable design</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Drainage Efficiency</div>
              <div className="st-metric-value">96%</div>
              <div className="st-metric-delta">Optimal dewatering</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Deformation Velocity</div>
              <div className="st-metric-value">2.1 mm/day</div>
              <div className="st-metric-delta muted">Nominal background</div>
            </div>
            <div className="st-metric">
              <div className="st-metric-label">Mine TARP Status</div>
              <div className="st-metric-value">Level 0</div>
              <div className="st-metric-delta">All benches safe</div>
            </div>
          </>
        )}
      </div>

      {/* 3D WebGL Simulation Viewport with Exact Streamlit HUD & Controls */}
      <div 
        style={{ position: 'relative', width: '100%', height: '420px', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(0, 242, 254, 0.3)' }}
        onClick={initAudio}
      >
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

        {/* HUD Box matching Streamlit line 638 */}
        <div style={{
          position: 'absolute', top: '12px', left: '16px', color: 'white',
          background: 'rgba(13, 20, 34, 0.94)', padding: '12px 18px',
          borderRadius: '10px', border: '1px solid rgba(0, 242, 254, 0.45)',
          fontSize: '13px', lineHeight: '1.5', pointerEvents: 'none',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.6)'
        }}>
          <b style={{ color: '#00f2fe' }}>{chosenLabel}</b><br />
          Simulation Status: <span style={{ color: '#00e676' }}>{isRunning?'SIMULATED':'PAUSED'}</span><br />
          Current Factor of Safety: <span style={{ color: '#ff1744', fontWeight: 'bold' }}>{fosDisplay}</span><br />
          <span style={{ color: '#ffab00', fontWeight: 'bold' }}>{hudMetric}</span>
        </div>

        {/* Controls matching Streamlit line 645 */}
        <div style={{
          position: 'absolute', bottom: '14px', left: '16px', display: 'flex', gap: '8px', alignItems: 'center'
        }}>
          <button 
            onClick={() => setIsRunning(!isRunning)} 
            className="st-btn"
          >
            {isRunning ? "⏸ Pause" : "▶ Resume"}
          </button>
          <button 
            onClick={() => { simTimeRef.current = 0; }} 
            className="st-btn"
          >
            🔄 Restart
          </button>
          <button 
            onClick={() => setSoundOn(!soundOn)} 
            className="st-btn"
          >
            {soundOn ? "🔊 Mute Sound" : "🔇 Unmute Sound"}
          </button>
        </div>
      </div>

    </div>
  );
}
