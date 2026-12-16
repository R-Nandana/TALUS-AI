import {useState,useEffect,useRef} from 'react'
import {Terrain} from './MineWorkspace'
import {api} from '../services/api'
import {assess} from '../services/risk.mjs'

const controls=[['rainfall_mm','Rainfall','mm',500],['groundwater_level','Groundwater','m',100],['pore_pressure_kpa','Pore pressure','kPa',1000]]
function Voice({summary}){
 const [message,set]=useState(''),mic=useRef(null)
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
 useEffect(()=>()=>{mic.current?.abort();window.speechSynthesis?.cancel()},[summary])
 function say(text){
  set(text)
  if(window.speechSynthesis){
   window.speechSynthesis.cancel()
   window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
  }
 }
 function listen(){
  try{
   const engine=new Recognition()
   mic.current=engine;engine.lang='en-IN'
   set('Listening… Ask for risk, rainfall or a summary.')
   engine.onresult=e=>{
    const q=e.results[0][0].transcript
    if(/rain/i.test(q))say(summary.split(';')[1])
    else if(/risk|summary|sector|safety|status/i.test(q))say(summary)
    else set('Try “sector summary” or “rainfall”.')
   }
   engine.onerror=()=>set('Voice input unavailable. Use Read summary.')
   engine.start()
  }catch{set('Use Read summary instead.')}
 }
 return <div><button onClick={()=>say(summary)}>Read summary</button> {Recognition&&<button onClick={listen}>Ask by voice</button>}
 {message&&<p role="status">{message}</p>}</div>
}
export default function PitRoom({rows,id,select,go}){
 const [history,setHistory]=useState(null),[model,setModel]=useState(null)
 const [index,seek]=useState(null),[playing,play]=useState(false),[draft,edit]=useState({})
 const [full,expand]=useState(false)
 useEffect(()=>{
  let active=true
  api.getSectorHistory(id,60).then(r=>{if(active)setHistory(r.history.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)))}).catch(()=>{if(active)setHistory([])})
  fetch('/classifier.json').then(r=>r.json()).then(r=>{if(active)setModel(r)}).catch(()=>{if(active)setModel(false)})
  const esc=e=>{if(e.key==='Escape')expand(false)}
  window.addEventListener('keydown',esc)
  return ()=>{active=false;window.removeEventListener('keydown',esc)}
 },[id])
 const n=history?.length||0
 useEffect(()=>{
  if(!playing)return
  if(index>=n-1){play(false);return}
  const timer=setTimeout(()=>seek(index+1),900)
  return ()=>clearTimeout(timer)
 },[playing,index,n])
 const record=history?.[index??n-1]||rows.find(x=>x.sector_id===id)
 if(!record||!rows.length)return <p>Waiting for mine records…</p>
 const sample={...record,...draft}
 let result,detail
 if(model)try{
  result=assess(sample,model)
  const ref=assess({...sample,pore_pressure_kpa:0},model)
  detail='At zero pore pressure, keeping other inputs fixed, the model gives FoS '+ref.fos.toFixed(3)+' and class '+ref.label+'.'
 }catch(e){detail=e.message}
 const label=result?.label??record.ml_risk_label
 const fos=result?.fos??record.factor_of_safety
 const changed=Object.keys(draft).length>0
 const list=[...rows].sort((a,b)=>a.sector_id.localeCompare(b.sector_id,undefined,{numeric:true})).map(x=>x.sector_id===id?{...record,ml_risk_label:label}:x)
 function scrub(i){edit({});play(false);seek(i)}
 return <section className={'mx pit'+(full?' widePit':'')}>
 <div className="pitHead"><div><span className="eyebrow">OPEN PIT &nbsp; / &nbsp; SYNTHETIC DATA</span><h1>Mine control room</h1></div>
 <button onClick={()=>expand(!full)}>{full?'Exit focus':'Focus mode'}</button></div>
 <div className="pitGrid"><div style={{minWidth:0}}>
 <Terrain rows={list} id={id} select={select} rain={sample.rainfall_mm}/>
 <div className="mx-card replay"><b>{id} · {record.timestamp}</b>
 {n>1?<><svg viewBox="0 0 600 48" preserveAspectRatio="none" width="100%" height="48" aria-label="Historical factor of safety">
 <polyline points={history.map((r,i)=>[600*i/(n-1),46-r.factor_of_safety*44/Math.max(1,...history.map(x=>x.factor_of_safety))].join(',')).join(' ')} fill="none" stroke="#66e0cc" strokeWidth="2"/>
 <path stroke="#ffba55" strokeWidth="3" d={'M'+600*(index??n-1)/(n-1)+' 0v48'}/></svg>
 <input aria-label="Historical record" type="range" min="0" max={n-1} value={index??n-1} onChange={e=>scrub(+e.target.value)}/>
 <button onClick={()=>{edit({});if(index===null||index===n-1)seek(0);play(!playing)}}>{playing?'Pause':'Replay history'}</button> <button onClick={()=>scrub(null)}>Latest</button> &nbsp; FoS · {(index??n-1)+1}/{n}</>:<p>{history?'Replay unavailable':'Loading records…'}</p>}</div></div>
 <aside className="mx-card">
 <span className="eyebrow">{changed?'WHAT IF':'HISTORICAL RECORD'} / {id}</span>
 <h2>{changed&&!result?'Estimate unavailable':label+' · FoS '+Number(fos).toFixed(3)}</h2>
 <p>Recorded class {record.ml_risk_label} · FoS {record.factor_of_safety}<br/>Movement {record.deformation_rate_mm_day} mm/day</p>
 <Voice summary={'Synthetic sector '+id+'. '+(changed?'Scenario':'Recorded')+' risk '+(changed&&!result?'unavailable':label+', factor of safety '+fos)+'; rainfall '+sample.rainfall_mm+' millimetres.'}/>
 <hr/><h2>Test a change</h2>
 {controls.map(([key,name,unit,max])=><label key={key}>{name}<strong>{sample[key]} {unit}</strong>
 <input type="range" min="0" max={max} step=".1" disabled={!result||playing} value={sample[key]} onChange={e=>edit({...draft,[key]:+e.target.value})}/></label>)}
 <button onClick={()=>edit({})}>Reset inputs</button> <button onClick={()=>go('Risk Analysis')}>All inputs ↗</button>
 <p>Rain and groundwater are separate model inputs. Only pore pressure directly changes the slope equation here.</p>
 <hr/><b>Model comparison</b><p>{detail||(model===false?'Model unavailable':'Loading model…')}</p>
 <button onClick={()=>go('Evidence Explorer')}>Latest evidence ↗</button>
 </aside></div></section>
}
