import React, { useState } from 'react';
import { api } from '../services/api';

export default function VisionYolo() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [useSample, setUseSample] = useState(true);
  const [yoloData, setYoloData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [geoScreenData, setGeoScreenData] = useState(null);

  // Create synthetic mine test image
  const getSampleImageBlob = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 640, 480);
    grad.addColorStop(0, '#5a4634');
    grad.addColorStop(0.5, '#785b42');
    grad.addColorStop(1, '#3b2b1e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 480);

    // Benches
    ctx.strokeStyle = '#2d1e14';
    ctx.lineWidth = 6;
    for (let i = 80; i < 480; i += 70) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.bezierCurveTo(200, i + 20, 400, i - 20, 640, i + 10);
      ctx.stroke();
    }

    // Excavator
    ctx.fillStyle = '#ffab00';
    ctx.fillRect(240, 260, 110, 65);
    ctx.fillStyle = '#111';
    ctx.fillRect(225, 315, 140, 25);

    // Boom arm
    ctx.strokeStyle = '#ffab00';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(330, 265);
    ctx.lineTo(440, 180);
    ctx.lineTo(480, 230);
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = '16px monospace';
    ctx.fillText('MINE PIT BENCH 4 - EXCAVATION ZONE', 20, 40);

    return new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg');
    });
  };

  const handleUpload = (e) => {
    const f = e.target.files?.[0];
    if (f) {
      setSelectedFile(f);
      setPreviewUrl(URL.createObjectURL(f));
      setUseSample(false);
      setYoloData(null);
    }
  };

  const handleRunYolo = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      let fileToUpload = selectedFile;
      if (useSample || !fileToUpload) {
        const sampleBlob = await getSampleImageBlob();
        fileToUpload = new File([sampleBlob], 'sample_bench.jpg', { type: 'image/jpeg' });
        if (!previewUrl) setPreviewUrl(URL.createObjectURL(sampleBlob));
      }

      const [yoloRes, geoRes] = await Promise.all([
        api.detectYolo(fileToUpload),
        api.screenGeologicalVision(fileToUpload).catch(() => null),
      ]);
      setYoloData(yoloRes);
      setGeoScreenData(geoRes);
    } catch (err) {
      setErrorMsg(`Vision screening error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const cocoDetections = yoloData?.equipment_and_personnel_detections || [];
  const geoDetections = yoloData?.geological_hazard_detections || [];
  const surface = geoScreenData?.surface_screening || yoloData?.surface_screening || null;
  const matClf = geoScreenData?.material_classification || null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Title & Caption */}
      <div>
        <div className="eyebrow">VISUAL SCREENING PROTOTYPE · NOT CERTIFIED FOR FIELD HAZARD SIGN-OFF</div>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
          📸 Geological Surface Screening & Object Detection
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '0.86rem', marginTop: '4px' }}>
          Explicitly separates general COCO object detection (workers/trucks when enabled) from morphological surface screening (cracks, rockfall debris, deterioration) and synthetic-trained lithology texture classification.
        </p>
      </div>

      {/* Capability Disclosure Card */}
      <div className="st-info" style={{ borderLeft: '4px solid #f59e0b' }}>
        <strong style={{ color: '#fbbf24' }}>CAPABILITY BOUNDARY DISCLOSURE</strong>
        <div style={{ marginTop: '6px', fontSize: '0.84rem', color: '#e2e8f0' }}>
          • <strong>General Object Detection (YOLOv8n COCO):</strong> Pretrained on COCO 80 everyday classes (person, truck, car); has zero trained mine-crack or rockfall weights.<br />
          • <strong>Geological Screening:</strong> Morphological crack/rockfall/weathering cues are analytical heuristics; material classification was trained strictly on synthetic textures (`data/raw/images`).
        </div>
      </div>

      {/* Two Columns: Upload / Sample vs Detection Diagnostics */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        
        {/* Col 1: Bench Inspection Image Input */}
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px' }}>
            Bench Inspection Image Input
          </h3>
          
          <div>
            <label style={{ fontSize: '0.82rem', color: '#cbd5e1', display: 'block', marginBottom: '6px' }}>
              Upload mine bench / quarry image (JPEG/PNG)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={handleUpload}
              className="st-input"
            />
          </div>

          <div style={{ marginTop: '12px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem' }}>
              <input
                type="checkbox"
                checked={useSample}
                onChange={(e) => {
                  setUseSample(e.target.checked);
                  if (e.target.checked) setSelectedFile(null);
                }}
              />
              <span>Or use bundled pit sample image</span>
            </label>
          </div>

          {/* Image Preview Container */}
          <div style={{ 
            marginTop: '16px', 
            background: 'rgba(7, 11, 20, 0.9)', 
            border: '1px solid rgba(255,255,255,0.1)', 
            borderRadius: '10px', 
            overflow: 'hidden',
            minHeight: '260px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px'
          }}>
            {previewUrl ? (
              <>
                <img src={previewUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '340px', borderRadius: '6px' }} />
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '8px' }}>
                  {useSample ? "Bundled Geological Sample" : "Uploaded Image"}
                </div>
              </>
            ) : (
              <div style={{ color: '#64748b', fontSize: '0.84rem', textAlign: 'center' }}>
                Sample or uploaded image will preview here
              </div>
            )}
          </div>
        </div>

        {/* Col 2: YOLOv8 Detection Diagnostics */}
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '10px' }}>
            YOLOv8 Detection Diagnostics
          </h3>

          <button
            onClick={handleRunYolo}
            disabled={loading}
            className="st-btn st-btn-primary"
            style={{ width: '100%', padding: '11px', fontSize: '0.9rem' }}
          >
            {loading ? "INFERENCING WITH YOLOV8..." : "RUN YOLO HAZARD DETECTOR"}
          </button>

          {errorMsg && <div className="st-error" style={{ marginTop: '12px' }}>{errorMsg}</div>}

          {/* Detections Output */}
          {yoloData && (
            <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {yoloData.annotated_image_base64 && (
                <div>
                  <img
                    src={`data:image/jpeg;base64,${yoloData.annotated_image_base64}`}
                    alt="YOLO Annotations"
                    style={{ width: '100%', borderRadius: '8px', border: '1px solid rgba(0,242,254,0.3)' }}
                  />
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '4px' }}>
                    YOLOv8 Annotated Detections
                  </div>
                </div>
              )}

              <div style={{ fontSize: '0.88rem', color: '#e2e8f0' }}>
                <strong>Screening Assessment:</strong> {yoloData.safety_assessment}
              </div>
              {yoloData.model_notice && (
                <div style={{ fontSize: '0.8rem', color: '#fbbf24' }}>{yoloData.model_notice}</div>
              )}

              {/* Separated COCO vs Geological Detections */}
              <div style={{ overflowX: 'auto' }}>
                <table className="st-dataframe">
                  <thead>
                    <tr>
                      <th>Label</th>
                      <th>Source Module</th>
                      <th>Confidence</th>
                      <th>Bounding Box</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(yoloData.detections || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ color: '#94a3b8' }}>
                          No COCO objects or morphological hazard boxes flagged in this image.
                        </td>
                      </tr>
                    ) : (
                      (yoloData.detections || []).map((det, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight: 600 }}>{det.label}</td>
                          <td style={{ fontSize: '0.78rem', color: det.source === 'yolov8n_coco' ? '#38bdf8' : '#fbbf24' }}>
                            {det.source === 'yolov8n_coco' ? 'YOLOv8 COCO Object' : 'Morphological Screen'}
                          </td>
                          <td style={{ color: '#00e676', fontWeight: 'bold' }}>
                            {(Number(det.confidence || 0) * 100).toFixed(1)}%
                          </td>
                          <td style={{ fontFamily: 'monospace' }}>
                            [{Array.isArray(det.box) ? det.box.join(', ') : 'N/A'}]
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {cocoDetections.length === 0 && geoDetections.length > 0 && (
                <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  Note: Detections above come from morphological surface heuristics only ({yoloData.capability_disclosure}).
                </div>
              )}
            </div>
          )}
        </div>

      </div>

      <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '14px 0' }} />

      {/* Live Surface Screening Metrics & Synthetic-Trained Lithology Texture Classifier */}
      <div>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '8px' }}>
          Morphological Surface Indicators & Material Texture Context
        </h3>
        {surface ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '12px' }}>
            <div className="card" style={{ padding: '12px' }}>
              <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Visible Linear Crack Score</div>
              <strong style={{ fontSize: '1.25rem', color: surface.visible_crack_score >= 0.42 ? '#f87171' : '#34d399' }}>
                {(surface.visible_crack_score * 100).toFixed(1)}%
              </strong>
            </div>
            <div className="card" style={{ padding: '12px' }}>
              <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Rockfall Debris Indicator</div>
              <strong style={{ fontSize: '1.25rem', color: surface.rockfall_indicator_score >= 0.45 ? '#fbbf24' : '#34d399' }}>
                {(surface.rockfall_indicator_score * 100).toFixed(1)}%
              </strong>
            </div>
            <div className="card" style={{ padding: '12px' }}>
              <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Surface Deterioration / Moisture</div>
              <strong style={{ fontSize: '1.25rem', color: '#38bdf8' }}>
                {(surface.surface_deterioration_score * 100).toFixed(1)}%
              </strong>
            </div>
            {matClf && (
              <div className="card" style={{ padding: '12px' }}>
                <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Material Class (Synthetic RF)</div>
                <strong style={{ fontSize: '1.1rem', color: '#e2e8f0' }}>
                  {matClf.predicted_material} ({(Number(matClf.confidence || 0) * 100).toFixed(1)}%)
                </strong>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '4px' }}>
                  Held-out synthetic test acc: {matClf.heldout_test_accuracy ? `${(matClf.heldout_test_accuracy * 100).toFixed(1)}%` : '—'}
                </div>
              </div>
            )}
          </div>
        ) : (
          <p style={{ color: '#94a3b8', fontSize: '0.84rem' }}>
            Run screening above to compute live morphological crack, rockfall, weathering, and GLCM texture metrics from your image.
          </p>
        )}
      </div>

    </div>
  );
}
