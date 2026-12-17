import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function MohrCoulomb3D({ normalStress = 180, shearStress = 85, cohesion = 25, frictionAngle = 32 }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight || 280;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(30, 25, 40);
    camera.lookAt(0, 5, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.replaceChildren(renderer.domElement);

    // Axes
    const axes = new THREE.AxesHelper(20);
    scene.add(axes);

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0x00f2fe, 1.5);
    dirLight.position.set(20, 40, 20);
    scene.add(dirLight);

    // Group
    const group = new THREE.Group();
    scene.add(group);

    // Principal Stress Ellipsoid
    // Sigma1 (axial), Sigma3 (confining)
    const s1 = Math.max(normalStress / 15, 2);
    const s3 = Math.max((normalStress * 0.4) / 15, 1.2);
    const s2 = (s1 + s3) / 2;

    const ellipsoidGeom = new THREE.SphereGeometry(1, 32, 24);
    ellipsoidGeom.scale(s1, s2, s3);

    // Calculate shear strength: tau_crit = c + sigma * tan(phi)
    const phiRad = (frictionAngle * Math.PI) / 180;
    const shearStrength = cohesion + normalStress * Math.tan(phiRad);
    const isFailed = shearStress >= shearStrength;

    const ellipsoidMat = new THREE.MeshStandardMaterial({
      color: isFailed ? 0xff1744 : 0x00f2fe,
      roughness: 0.3,
      metalness: 0.4,
      transparent: true,
      opacity: 0.75,
      wireframe: false
    });
    const ellipsoid = new THREE.Mesh(ellipsoidGeom, ellipsoidMat);
    ellipsoid.position.set(0, s2 / 2, 0);
    group.add(ellipsoid);

    // Wireframe cage
    const wireGeom = ellipsoidGeom.clone();
    const wireMat = new THREE.MeshBasicMaterial({
      color: isFailed ? 0xff6b81 : 0xa855f7,
      wireframe: true,
      transparent: true,
      opacity: 0.4
    });
    const wire = new THREE.Mesh(wireGeom, wireMat);
    wire.position.copy(ellipsoid.position);
    group.add(wire);

    // Failure Envelope Plane (Shear Failure boundary)
    const planeGeom = new THREE.PlaneGeometry(35, 25);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0xffab00,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
      wireframe: true
    });
    const failurePlane = new THREE.Mesh(planeGeom, planeMat);
    failurePlane.rotation.x = Math.PI / 2 - phiRad;
    failurePlane.position.set(0, cohesion / 8, 0);
    group.add(failurePlane);

    // Animation loop
    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      group.rotation.y += 0.008;
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight || 280;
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
  }, [normalStress, shearStress, cohesion, frictionAngle]);

  return (
    <div className="relative w-full h-[280px] rounded-xl overflow-hidden bg-black/40 border border-white/10">
      <div ref={containerRef} className="w-full h-full" />
      <div className="absolute top-2 left-3 font-mono text-[11px] text-slate-400 bg-black/70 px-2 py-0.5 rounded border border-white/10">
        3D MOHR-COULOMB STRESS STATE (σ₁, σ₂, σ₃)
      </div>
      <div className="absolute bottom-2 left-3 font-mono text-[10px] text-cyan-300">
        Rotates in real-time • Safe vs Yield Envelope
      </div>
    </div>
  );
}
