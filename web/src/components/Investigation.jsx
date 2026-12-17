import {canWrite} from '../services/api';
import {read,remember} from '../services/demo';
import {useRef,useState} from 'react';
import {fields, assess} from '../services/risk.mjs';
import {api} from '../services/api';

export function Reading({s}) {
  return <div className="mx-stats">{[['Recorded class',s.ml_risk_label],['Factor of safety',s.factor_of_safety],['Rainfall · mm',s.rainfall_mm],['Motion · mm/day',s.deformation_rate_mm_day]].map(([k,v])=><div key={k}>{k}<strong>{v??'—'}</strong></div>)}</div>
}

export default function Investigation({s, evidence, go}) {
  const [draft,setDraft]=useState(null);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(()=>read('runs'));
  const saveLock=useRef(false);
  if(!s) return <p role="status">Waiting for sector records…</p>;
  const data=draft??s;
  const change=(k,v)=>{
    setResult(null);setError('');
    setDraft({...data,[k]:v,...(k==='recent_blasting' && !Number(v)?{blast_intensity:0}:{})});
  };
  async function run(e){
    e.preventDefault();
    setBusy(true);setError('');setResult(null);
    try {
      const response=await fetch('/classifier.json');
      if(!response.ok) throw Error('Model unavailable. Reload this page to retry.');
      const r=assess(data,await response.json());
      setDraft({...data});setResult(r);
    }catch(err){setError(err.message)}
    finally{setBusy(false)}
  }
  async function save(){
    if(saveLock.current) return;
    saveLock.current=true;
    setBusy(true);setError('');
    try {
      const payload=Object.fromEntries(fields.map(([k])=>[k,Number(data[k])]));
      const idempotencyKey=crypto.randomUUID();
      const trustRes=await api.predictTrustAware(
        {...payload,sector_id:s.sector_id,scenario_name:data.scenario_name,idempotency_key:idempotencyKey},
        idempotencyKey
      );
      const record=trustRes;
      setResult({...result,record,trustRes});
    }catch(err){setError('Could not save. Sign in as Engineer or Admin. '+err.message)}
    finally{saveLock.current=false;setBusy(false)}
  }
  return <section className="mx">
    <div className="eyebrow">SYNTHETIC RECORD / {s.sector_id} / {s.timestamp}</div>
    <h1>{evidence?'Evidence Explorer':'Risk Analysis'}</h1>
    <p>{evidence?'Compare the original sensor readings with the stored physics and model results.':'Edit a copy of the record. Running a scenario leaves stored readings and alerts unchanged.'}</p>
    <Reading s={s}/>
    {evidence?<div className="mx-card">
      <h2>{s.scenario_name} · Record #{s.id??s.saved_db_id??'—'}</h2>
      <p>Physics category · {s.physics_category??'Unavailable'} &nbsp; / &nbsp; Stored class probability · {s.ml_risk_probability==null?'—':(100*s.ml_risk_probability).toFixed(1)+'%'}</p>
      <div className="mx-fields">{fields.map(([key,label])=><div key={key}>{label}<strong>{key==='recent_blasting'&&s[key]!=null?(Number(s[key])?'Yes':'No'):s[key]??'—'}</strong></div>)}</div>
      <p>Source · TALUS mine overview. These readings describe the selected record. They do not establish which feature caused its classification.</p>
      <button onClick={()=>go('Risk Analysis')}>Test a scenario →</button> <button onClick={()=>go('Sector Intelligence')}>View history</button>
    </div>:<form className="mx-card" onSubmit={run}>
      <fieldset disabled={busy}><div className="mx-fields">
        {fields.map(([k,label,min,max])=><label key={k}>{label}
          {k==='recent_blasting'?<select value={Number(data[k]??0)} onChange={e=>change(k,e.target.value)}><option value="0">No</option><option value="1">Yes</option></select>:
          <input name={k} type="number" required step="any" min={min} max={max} disabled={k==='blast_intensity'&&!Number(data.recent_blasting)} value={data[k]??''} onChange={e=>change(k,e.target.value)}/>}
        </label>)}
        <label>Scenario name<input required pattern=".*\S.*" maxLength={90} value={data.scenario_name??''} onChange={e=>change('scenario_name',e.target.value)}/></label>
      </div>
      <button className="mx-primary" type="submit">{busy?'Processing…':'Run analysis'}</button> <button type="button" onClick={()=>{setDraft(null);setError('');setResult(null)}}>Reset</button> <button type="button" onClick={()=>go('Evidence Explorer')}>See evidence</button>
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      {result&&<div className="mx-result" role="status"><span className="eyebrow">SCENARIO / {data.scenario_name}</span>
        <h2>SVM · {result.label} &nbsp; / &nbsp; Factor of safety · {result.fos.toFixed(3)}</h2>
        <p>Calculated in this browser using the project’s SVM and simplified slope equation. Research demo only.</p>
        {result.record?<div style={{marginTop:'10px'}}>
          <p>Saved record #{result.record.saved_db_id} · Class probability {(result.record.ml_risk_probability*100).toFixed(1)}%</p>
          <div style={{display:'flex',gap:'8px',marginTop:'8px'}}>
            <a className="mx-primary" href={api.getAssessmentPdfUrl(result.record.saved_db_id)}>Download PDF report</a>
            <a className="mx-primary" href={api.getAssessmentCsvUrl(result.record.saved_db_id)}>Download CSV report</a>
          </div>
          {result.trustRes && <p style={{fontSize:'0.88rem',color:'#cbd5e1'}}>
            Trust-Aware Prediction: <strong>{result.trustRes.abstained ? 'ABSTAINED (SENSOR HOLD)' : result.trustRes.predicted_risk_category}</strong> · Reliability {(Number(result.trustRes.overall_data_reliability ?? 0)*100).toFixed(1)}% · Conformal Set: [{(result.trustRes.uncertainty?.conformal_prediction_set || []).join(', ')}] · Action: {result.trustRes.recommended_action}
          </p>}
        </div>:canWrite()&&!window.talusPreview?<button disabled={busy} type="button" onClick={save}>Save & Run Trust-Aware Assessment</button>:<button type="button" disabled={result.local} onClick={()=>{try{setSaved(remember('runs',{data,label:result.label,fos:result.fos}));setResult({...result,local:true});setError('')}catch(e){setError(e.message)}}}>{result.local?'Saved on this device':'Save on this device'}</button>}
      </div>}
      {!canWrite()&&<div><h3>Saved scenarios · {s.sector_id}</h3><p>Last 40 saves across sectors in this browser. No server alerts are created. Select a scenario to restore its inputs.</p>
      {saved.filter(x=>x.data?.sector_id===s.sector_id).map((x,i)=><button key={i} disabled={busy} type="button" onClick={()=>{setDraft(x.data);setError('');setResult(null)}}>{x.data.scenario_name} · {x.label} · FoS {Number(x.fos).toFixed(3)} · {new Date(x.time).toLocaleString()}</button>)}</div>}
    </form>}
  </section>
}
