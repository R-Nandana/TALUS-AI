import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const RISK_COLORS = {
  Low: '#36d6c0',
  Moderate: '#ffb547',
  High: '#ff8a34',
  Critical: '#ff5252',
};

const MODES = [
  ['risk', 'Risk'],
  ['sensor', 'Sensor reliability'],
  ['geological', 'Geological materials'],
  ['displacement', 'Displacement'],
  ['history', 'Historical replay'],
];

function markerColor(sector, mode) {
  if (mode === 'sensor') {
    const reliability = Number(sector.overall_data_reliability ?? 0);
    return reliability >= 0.75 ? '#36d6c0' : reliability >= 0.45 ? '#ffb547' : '#ff5252';
  }
  if (mode === 'displacement') {
    const displacement = Number(sector.deformation_rate_mm_day ?? 0);
    return displacement >= 15 ? '#ff5252' : displacement >= 8 ? '#ff8a34' : '#36d6c0';
  }
  if (mode === 'geological') return '#b69370';
  if (mode === 'history') return '#99acaf';
  return RISK_COLORS[sector.ml_risk_label] || '#99acaf';
}

function labelTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(9,14,16,.92)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#36d6c0';
  context.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  context.fillStyle = '#f0f4f3';
  context.font = '700 30px Inter, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export default function Mine3D({ sectors = [], selectedSector = 'S1', onSelectSector }) {
  const containerRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const [mode, setMode] = useState('risk');
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!context) {
      setFallback(true);
      return;
    }
    setFallback(false);

    const width = container.clientWidth;
    const height = Math.max(420, container.clientHeight);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090e10');
    scene.fog = new THREE.FogExp2('#090e10', 0.018);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 300);
    camera.position.set(38, 34, 42);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    container.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 18;
    controls.maxDistance = 110;
    controls.target.set(0, 2, 0);
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#d9e4df', '#4b3325', 1.6));
    const sun = new THREE.DirectionalLight('#ffdb9b', 2.2);
    sun.position.set(-32, 48, 18);
    sun.castShadow = true;
    scene.add(sun);

    const terrainGeometry = new THREE.PlaneGeometry(72, 72, 72, 72);
    const positions = terrainGeometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const y = positions.getY(i);
      const radial = Math.sqrt(x * x + y * y);
      const heightValue = (
        Math.sin(x * 0.18) * 1.2
        + Math.cos(y * 0.16) * 1.0
        + Math.sin((x + y) * 0.08) * 0.8
        - Math.exp(-radial * radial / 220) * 5.5
      );
      positions.setZ(i, heightValue);
    }
    terrainGeometry.computeVertexNormals();
    terrainGeometry.rotateX(-Math.PI / 2);
    const terrain = new THREE.Mesh(
      terrainGeometry,
      new THREE.MeshStandardMaterial({
        color: '#6d4c31',
        roughness: 0.92,
        metalness: 0.02,
        flatShading: true,
      })
    );
    terrain.receiveShadow = true;
    scene.add(terrain);

    const benchMaterial = new THREE.MeshStandardMaterial({
      color: '#8f7558',
      roughness: 0.88,
      transparent: true,
      opacity: 0.72,
    });
    for (let tier = 0; tier < 4; tier += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(17 - tier * 3.2, 0.28, 8, 64),
        benchMaterial
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.2 + tier * 1.7;
      scene.add(ring);
    }

    const sectorGroup = new THREE.Group();
    const ordered = [...sectors].sort((a, b) =>
      String(a.sector_id).localeCompare(String(b.sector_id), undefined, { numeric: true })
    );
    const markerMeshes = [];
    ordered.forEach((sector, index) => {
      const x = (index % 5) * 12 - 24;
      const z = Math.floor(index / 5) * 19 - 9.5;
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 18, 18),
        new THREE.MeshStandardMaterial({
          color: markerColor(sector, mode),
          emissive: markerColor(sector, mode),
          emissiveIntensity: sector.sector_id === selectedSector ? 0.8 : 0.18,
        })
      );
      marker.position.set(x, 3.5, z);
      marker.userData.sectorId = sector.sector_id;
      markerMeshes.push(marker);
      sectorGroup.add(marker);

      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: labelTexture(sector.sector_id), transparent: true })
      );
      sprite.scale.set(5.2, 1.95, 1);
      sprite.position.set(x, 6.2, z);
      sectorGroup.add(sprite);
    });
    scene.add(sectorGroup);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pick = (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(markerMeshes, false)[0];
      if (hit?.object?.userData?.sectorId && onSelectSector) {
        onSelectSector(hit.object.userData.sectorId);
      }
    };
    renderer.domElement.addEventListener('pointerup', pick);

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = container.clientWidth;
      const nextHeight = Math.max(420, container.clientHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
    });
    resizeObserver.observe(container);

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerup', pick);
      controls.dispose();
      renderer.dispose();
      scene.traverse((object) => {
        object.geometry?.dispose?.();
        if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
        else object.material?.dispose?.();
      });
    };
  }, [sectors, selectedSector, mode, onSelectSector]);

  const resetView = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(38, 34, 42);
    controlsRef.current.target.set(0, 2, 0);
    controlsRef.current.update();
  };

  const topDown = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(0, 72, 0.01);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  };

  const fullscreen = () => {
    containerRef.current?.requestFullscreen?.();
  };

  return (
    <div className="mine-3d">
      <div className="mine-3d-toolbar">
        {MODES.map(([value, label]) => (
          <button key={value} type="button" className={mode === value ? 'active' : ''} onClick={() => setMode(value)}>
            {label}
          </button>
        ))}
        <button type="button" onClick={topDown}>Top-down</button>
        <button type="button" onClick={resetView}>Reset camera</button>
        <button type="button" onClick={fullscreen}>Fullscreen</button>
      </div>
      <div ref={containerRef} className="mine-3d-canvas" aria-label="Procedural Three.js mine digital twin" />
      {fallback && (
        <div className="mine-3d-fallback" role="status">
          WebGL is unavailable. The sector table remains available for inspection.
        </div>
      )}
      <p className="mine-3d-provenance">
        Procedural terrain and marker positions only. Sector colours use the selected
        application record; they are not surveyed geometry or measured live telemetry.
      </p>
    </div>
  );
}
