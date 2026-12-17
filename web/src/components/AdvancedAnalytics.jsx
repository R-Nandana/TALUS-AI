import {useState,useEffect} from 'react'
import {api} from '../services/api'
const metrics={factor_of_safety:'Factor of safety',deformation_rate_mm_day:'Deformation · mm/day',rainfall_mm:'Rainfall · mm',pore_pressure_kpa:'Pore pressure · kPa'}
export default function AdvancedAnalytics({sectors,go}){
 const ids=sectors.map(s=>s.sector_id).sort().join(',')
 const [history,set]=useState([]),[metric,choose]=useState('factor_of_safety'),[count,limit]=useState(24),[epoch,retry]=useState(0)
 useEffect(()=>{
  if(!ids)return
  let active=true
  set([])
  Promise.all(ids.split(',').map(async id=>{
   try{const {history}=await api.getSectorHistory(id,60)
    return {id,rows:history.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp))}
   }catch{return {id,rows:[]}}
  })).then(h=>{if(active)set(h)})
  return ()=>{active=false}
 },[ids,epoch])
 const rows=history.map(({id,rows})=>{
  const slice=rows.slice(-count),values=slice.map(x=>x[metric])
  if(values.length<2||!values.every(Number.isFinite))return {id}
  return {id,values,dates:slice[0].timestamp+' → '+slice.at(-1).timestamp,delta:values.at(-1)-values[0]}
 }).sort((a,b)=>a.values?b.values?(metric==='factor_of_safety'?1:-1)*(a.delta-b.delta):-1:1)
 const all=rows.flatMap(r=>r.values||[]),lo=Math.min(...all),span=Math.max(...all)-lo||1
 return <section className="mx"><span className="eyebrow">ADVANCED ANALYTICS / SYNTHETIC HISTORY</span>
 <h1>Compare sector trends</h1><p>See which sector changed most between its first and last reading. Largest {metric==='factor_of_safety'?'drops':'increases'} appear first. Charts share a vertical scale. Dates can differ by sector.</p>
 <div className="mx-bar"><select aria-label="Metric" value={metric} onChange={e=>choose(e.target.value)}>{Object.entries(metrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 {[12,24,60].map(n=><button key={n} aria-pressed={count===n} onClick={()=>limit(n)}>Last {n}</button>)}<button onClick={()=>retry(epoch+1)}>Refresh</button></div>
 {!history.length&&<p>Loading history…</p>}
 {rows.map(({id,values:v,dates,delta})=><div key={id} className="mx-card" style={{marginTop:8,padding:14}}>
 <div className="mx-bar"><button onClick={()=>go('Sector Intelligence',id)}>{id} ↗</button>
 {v?<><svg width="180" height="42" viewBox="0 0 180 42"><polyline stroke="#69dfd5" strokeWidth="2" fill="none" points={v.map((x,i)=>[180*i/(v.length-1),39-36*(x-lo)/span].join(',')).join(' ')}/></svg>
 <span>{v[0].toFixed(2)} → {v.at(-1).toFixed(2)}</span><strong>Change {delta>0?'+':''}{delta.toFixed(2)}</strong>
 <small>{v.length} readings · {dates}</small></>:<span>Insufficient history · Try Refresh</span>}</div></div>)}</section>
}
