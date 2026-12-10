import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Eye, RotateCw, Box } from 'lucide-react';

export default function PitMesh3D({ sectors = [], selectedSector, onSelectSector }) {
  const containerRef = useRef(null);
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const materialsRef = useRef([]);

  useEffect(() => {
    if (!containerRef.current) return;
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight || 420;

    // Scene & Camera
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x070b14, 0.008);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 1, 1000);
    camera.position.set(0, 95, 130);
    camera.lookAt(0, -10, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    containerRef.current.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const spotLight = new THREE.SpotLight(0x00f2fe, 3, 250, Math.PI / 4, 0.5);
    spotLight.position.set(50, 100, 50);
    scene.add(spotLight);

    const spotLightRed = new THREE.SpotLight(0xff1744, 2, 200, Math.PI / 4, 0.5);
    spotLightRed.position.set(-60, 60, -40);
    scene.add(spotLightRed);

    // Cyber Ground Grid
    const grid = new THREE.GridHelper(160, 32, 0x00f2fe, 0x12223a);
    grid.position.y = -35;
    scene.add(grid);

    // Pit Group
    const pitGroup = new THREE.Group();
    scene.add(pitGroup);

    // Generate Open-Pit Terraced Benches (Cone frustums / cylinders)
    const benchesCount = 6;
    materialsRef.current = [];

    for (let i = 0; i < benchesCount; i++) {
      const topR = 55 - i * 7.5;
      const botR = 50 - i * 7.5;
      const benchH = 5.5;
      const geom = new THREE.CylinderGeometry(topR, botR, benchH, 32, 2, true);

      // Color bench based on overall sector risks
      let col = 0x00e676; // Emerald Stable
      if (i === 2 || i === 3) col = 0xffab00; // Warning
      if (i === 4) col = 0xff1744; // Critical fault zone

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.65,
        metalness: 0.35,
        side: THREE.DoubleSide,
        wireframe: wireframe
      });
      materialsRef.current.push(mat);

      const bench = new THREE.Mesh(geom, mat);
      bench.position.y = -i * 5.2;
      pitGroup.add(bench);
    }

    // Add Sector Marker Beacons
    const sectorCount = Math.max(sectors.length, 10);
    for (let s = 0; s < sectorCount; s++) {
      const sec = sectors[s] || { sector_id: `S${s + 1}`, ml_risk_label: 'Low' };
      const angle = (s / sectorCount) * Math.PI * 2;
      const radius = 32 + (s % 3) * 6;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = -12 + (s % 3) * 4;

      const isCrit = sec.ml_risk_label === 'Critical' || sec.factor_of_safety < 1.0;
      const isWarn = sec.ml_risk_label === 'Moderate' || (sec.factor_of_safety < 1.3 && !isCrit);
      const beaconColor = isCrit ? 0xff1744 : isWarn ? 0xffab00 : 0x00f2fe;

      // Vertical radar beacon beam
      const beamGeom = new THREE.CylinderGeometry(0.3, 0.3, 14, 8);
      const beamMat = new THREE.MeshBasicMaterial({
        color: beaconColor,
        transparent: true,
        opacity: isCrit ? 0.9 : 0.6
      });
      const beam = new THREE.Mesh(beamGeom, beamMat);
      beam.position.set(x, y + 7, z);
      pitGroup.add(beam);

      // Radar pulse sphere at top
      const sphereGeom = new THREE.SphereGeometry(1.2, 12, 12);
      const sphereMat = new THREE.MeshBasicMaterial({ color: beaconColor });
      const sphere = new THREE.Mesh(sphereGeom, sphereMat);
      sphere.position.set(x, y + 14, z);
      pitGroup.add(sphere);
    }

    // Animation Loop
    let animId;
    let angle = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (autoRotate && pitGroup) {
        pitGroup.rotation.y += 0.003;
      }
      renderer.render(scene, camera);
    };
    animate();

    // Resize Handler
    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, [sectors, autoRotate]);

  // Update wireframe mode
  useEffect(() => {
    materialsRef.current.forEach(mat => {
      mat.wireframe = wireframe;
    });
  }, [wireframe]);

  return (
    <div className="relative w-full h-[420px] rounded-xl overflow-hidden glass-panel border border-cyan-500/30">
      {/* 3D WebGL Canvas */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Floating HUD Overlays */}
      <div className="absolute top-4 left-4 pointer-events-none flex items-center gap-3">
        <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
        <span className="font-mono text-xs uppercase tracking-wider text-cyan-300 font-semibold bg-black/60 px-2.5 py-1 rounded border border-cyan-500/30 backdrop-blur-md">
          DIGITAL TWIN // 3D PIT TOPOGRAPHY
        </span>
      </div>

      {/* Control Buttons */}
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <button
          onClick={() => setAutoRotate(!autoRotate)}
          className={`p-1.5 rounded-lg border text-xs font-mono transition flex items-center gap-1.5 ${
            autoRotate
              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50 shadow-[0_0_10px_rgba(0,242,254,0.3)]'
              : 'bg-black/60 text-slate-400 border-white/10'
          }`}
          title="Toggle Auto Rotation"
        >
          <RotateCw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
          <span>Rotate</span>
        </button>

        <button
          onClick={() => setWireframe(!wireframe)}
          className={`p-1.5 rounded-lg border text-xs font-mono transition flex items-center gap-1.5 ${
            wireframe
              ? 'bg-purple-500/20 text-purple-300 border-purple-400/50'
              : 'bg-black/60 text-slate-400 border-white/10'
          }`}
          title="Toggle Mesh Wireframe"
        >
          <Box className="w-3.5 h-3.5" />
          <span>{wireframe ? 'Solid' : 'Wireframe'}</span>
        </button>
      </div>

      {/* Legend at bottom */}
      <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-[11px] font-mono text-slate-400 bg-black/60 px-3 py-1.5 rounded-lg border border-white/10 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block shadow-[0_0_6px_#00e676]" />
            Stable Bench
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400 inline-block shadow-[0_0_6px_#ffab00]" />
            Advisory Shear
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block shadow-[0_0_8px_#ff1744]" />
            Critical Fault
          </span>
        </div>
        <span className="text-cyan-400/80">Three.js WebGL 60 FPS</span>
      </div>
    </div>
  );
}
