// Fields use the same units and bounds as backend.schemas.SectorPredictRequest.
export const fields = [
 ['slope_height_m','Slope height · m',1,300],['slope_angle_deg','Slope angle · °',5,85],
 ['cohesion_kpa','Cohesion · kPa',0,500],['friction_angle_deg','Friction angle · °',1,75],
 ['unit_weight_kn_m3','Unit weight · kN/m³',10,40],['rainfall_mm','Rainfall · mm',0,500],
 ['groundwater_level','Groundwater level · m',0,100],['pore_pressure_kpa','Pore pressure · kPa',0,1000],
 ['deformation_rate_mm_day','Deformation · mm/day',0,200],['displacement_mm','Displacement · mm',0,2000],
 ['recent_blasting','Recent blasting',0,1],['blast_intensity','Blast intensity',0,10],['equipment_load','Equipment load · kPa',0,300]
];

export function assess(input, model) {
  const row = {};
  for (const [key,label,min,max] of fields) {
    const value = Number(input[key]);
    if (input[key] == null || String(input[key]).trim()==='' || !Number.isFinite(value) ||
        value < min || value > max || (key==='recent_blasting' && !Number.isInteger(value)))
      throw Error(label+' must be between '+min+' and '+max);
    row[key] = value;
  }
  const angle = row.slope_angle_deg*Math.PI/180;
  const weight = row.unit_weight_kn_m3*row.slope_height_m + row.equipment_load;
  const normal = Math.max(.1,weight*Math.cos(angle)**2-row.pore_pressure_kpa);
  const shear = weight*(Math.sin(angle)*Math.cos(angle)+.015*row.recent_blasting*row.blast_intensity);
  const fos = Number(((row.cohesion_kpa+normal*Math.tan(row.friction_angle_deg*Math.PI/180))/shear).toFixed(3));
  row.factor_of_safety = fos;

  // Reproduce scikit-learn SVC's pairwise RBF decisions and majority vote.
  const x = model.names.map(k=>(row[k]-model.means[k])/model.std[k]);
  const kernels = model.vectors.map(v=>Math.exp(-model.gamma*v.reduce((s,n,i)=>s+(n-x[i])**2,0)));
  const votes = model.counts.map(()=>0);
  const offsets = [0];
  for (const n of model.counts) offsets.push(offsets.at(-1)+n);
  let pair = 0;
  for(let i=0;i<votes.length;i++) for(let j=i+1;j<votes.length;j++) {
    let score = model.intercept[pair++];
    for(let k=offsets[i];k<offsets[i+1];k++) score += model.coefficients[j-1][k]*kernels[k];
    for(let k=offsets[j];k<offsets[j+1];k++) score += model.coefficients[i][k]*kernels[k];
    votes[score>0?i:j]++;
  }
  return {fos,label:model.labels[votes.indexOf(Math.max(...votes))]};
}
