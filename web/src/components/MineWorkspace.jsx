import {useState,useRef,useEffect} from 'react';
import {Reading} from './Investigation';
import './mine.css';

const colors={Critical:'#ff7982',High:'#ffb568',Moderate:'#f2de79',Low:'#56deae'};
const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));

function Schematic({rows,select,id}){
 const [yaw,rotate]=useState(-.35);
 const [pitch,tilt]=useState(.72);
 const [zoom,scale]=useState(1);
 const [layer,setLayer]=useState('Risk');
 const drag=useRef(null);
 // Project concentric bench ledges and vertical walls into camera space.
 function point(i,k){
   const a=i*Math.PI/40;
   const r=(278-8.8*k)*(1+.07*Math.cos(3*a)+.045*Math.sin(5*a));
   const x=r*Math.cos(a),y=.81*r*Math.sin(a);
   const u=x*Math.cos(yaw)-y*Math.sin(yaw),v=x*Math.sin(yaw)+y*Math.cos(yaw);
   const depth=Math.floor(k/2)*10-38;
   return [350+zoom*u,227+zoom*(v*Math.sin(pitch)+depth*Math.cos(pitch)),v*Math.cos(pitch)-depth*Math.sin(pitch)];
 }
 const faces=[];
 for(let k=0;k<23;k++)for(let i=0;i<80;i++){
   const p=[point(i,k),point(i+1,k),point(i+1,k+1),point(i,k+1)];
   const sector=rows[Math.floor(i*rows.length/80)];
   const selected=sector?.sector_id===id;
   const light=(k%2?22:46)+11*Math.cos(i*Math.PI/40+yaw)-k*.55;
   const fill=layer==='Risk'&&selected?'hsl(245 73% '+(light+19)+'%)':'hsl('+(20+k*.64)+' 48% '+light+'%)';
   faces.push({key:i+'-'+k,depth:p.reduce((sum,v)=>sum+v[2],0),points:p.map(v=>v.slice(0,2).join(',')).join(' '),fill,k});
 }
 return <div className="mx-card">
  <div className="mx-bar"><button onClick={()=>setLayer(layer==='Risk'?'Terrain':'Risk')}>{layer} layer ⇄</button>
  <button aria-label="Zoom out" onClick={()=>scale(clamp(zoom-.15,.6,1.6))}>−</button>
  <button aria-label="Zoom in" onClick={()=>scale(clamp(zoom+.15,.6,1.6))}>+</button>
  <button onClick={()=>{rotate(-.35);tilt(.72);scale(1)}}>Reset</button></div>
  <svg className="mx-pit" viewBox="0 0 700 455" aria-label="Rotatable schematic mine with sector markers"
   onPointerDown={e=>{if(e.target.closest('g'))return;drag.current=[e.clientX,e.clientY,yaw,pitch];e.currentTarget.setPointerCapture(e.pointerId)}}
   onLostPointerCapture={()=>drag.current=null}
   onPointerMove={e=>{if(drag.current){const [x,y,r,t]=drag.current;rotate(r+(e.clientX-x)*.009);tilt(clamp(t+(e.clientY-y)*.007,.28,1.55))}}}>
    <polygon fill="#18465e" points={Array.from({length:80},(_,i)=>point(i,23).slice(0,2).join(',')).join(' ')}/>
    {faces.sort((a,b)=>a.depth-b.depth).map(f=><polygon key={f.key} points={f.points} fill={f.fill} stroke={f.fill} strokeWidth=".65"/>)}
    {rows.map((s,i)=>{
      const [x,y]=point((i+.5)*80/rows.length,3);
      const color=layer==='Risk'?colors[s.ml_risk_label]||'#aaa':'#d4e3ff';
      return <g key={s.sector_id} transform={'translate('+x+' '+y+')'} role="button" tabIndex={0} aria-label={'Select '+s.sector_id} onClick={()=>select(s.sector_id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')select(s.sector_id)}}>
        <path d="M0 0v-19" stroke="white"/><circle r="4" fill={color}/>
        <rect x="-23" y="-46" width="46" height="29" rx="9" fill={s.sector_id===id?'#504ac6':'#101426'} stroke={color} strokeWidth="2"/>
        <text y="-26" textAnchor="middle" fill="white" fontSize="16">{s.sector_id}</text>
      </g>})}
  </svg>
  <label>Rotate <input type="range" min="-3.15" max="3.15" step=".01" value={Math.atan2(Math.sin(yaw),Math.cos(yaw))} onChange={e=>rotate(+e.target.value)}/></label>
  <label> Tilt <input type="range" min=".28" max="1.55" step=".01" value={pitch} onChange={e=>tilt(+e.target.value)}/></label>
  <p>Drag to orbit. Select a pin to inspect a sector. Geometry and pin positions are illustrative.</p>
 </div>
}

export default function MineWorkspace({twin,sectors,id,select,go,alerts,refresh}){
 const [filter,setFilter]=useState('All');
 const [sort,setSort]=useState('factor_of_safety');
 const rows=[...sectors].sort((a,b)=>a.sector_id.localeCompare(b.sector_id,undefined,{numeric:true}));
 const s=rows.find(x=>x.sector_id===id)??rows[0];
 const shown=rows.filter(x=>filter==='All'||x.ml_risk_label===filter).sort((a,b)=>sort==='factor_of_safety'?a[sort]-b[sort]:b[sort]-a[sort]);
 return <section className="mx">
  <div className="eyebrow">OPEN PIT / SYNTHETIC TELEMETRY</div>
  <h1>{twin?'3D Mine Digital Twin':'Mine Control Room'}</h1>
  <div className="mx-bar">
   <button className="mx-primary" onClick={()=>go(twin?'Mine Control Room':'3D Mine Digital Twin')}>{twin?'See all readings':'Explore in 3D'} →</button>
   <button onClick={()=>go('Alert Centre')}>{alerts?.length??'—'} active alerts</button>
   <button onClick={refresh}>Refresh readings</button>
  </div>
  {!s?<p>Sector data unavailable. Refresh to retry.</p>:<div className="mx-layout">
    {twin?<Terrain rows={rows} id={s.sector_id} select={select}/>:<div className="mx-card">
      <h2>Sector watch</h2>
      <div className="mx-bar">{['All',...new Set(rows.map(x=>x.ml_risk_label))].map(k=><button key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{k} · {rows.filter(x=>k==='All'||x.ml_risk_label===k).length}</button>)}
      <select aria-label="Sort readings" value={sort} onChange={e=>setSort(e.target.value)}><option value="factor_of_safety">Lowest FoS</option><option value="deformation_rate_mm_day">Fastest motion</option><option value="rainfall_mm">Most rain</option></select></div>
      <div className="mx-row"><span>ID</span><span>Class</span><span>FoS</span><span>mm/day</span></div>
      {shown.map(x=><button key={x.sector_id} className="mx-row" aria-pressed={x===s} onClick={()=>select(x.sector_id)}>
        <b>{x.sector_id}</b><span style={{color:colors[x.ml_risk_label]}}>{x.ml_risk_label}</span><span>{x.factor_of_safety??'—'}</span><span>{x.deformation_rate_mm_day??'—'}</span>
      </button>)}
    </div>}
    <aside className="mx-card"><div className="eyebrow">SELECTED SECTOR</div>
    <h2>{s.sector_id} · {s.ml_risk_label}</h2><p>{s.timestamp}</p>
    <Reading s={s}/>
    <p>Pore pressure · {s.pore_pressure_kpa??'—'} kPa</p>
    <div className="mx-bar"><button className="mx-primary" onClick={()=>go('Risk Analysis')}>Run a scenario</button><button onClick={()=>go('Evidence Explorer')}>Evidence</button><button onClick={()=>go('Sector Intelligence')}>History</button></div>
    </aside>
  </div>}
 </section>
}

import {quarry} from './quarry'
export function Terrain({rows,select,id,rain=0}){
 const fall=useRef(null)
 const [running,setRunning]=useState(false)
 useEffect(()=>{if(running){const timer=setTimeout(()=>setRunning(false),8000);return ()=>clearTimeout(timer)}},[running])
 function release(){
  const angle=2*Math.PI*(rows.findIndex(x=>x.sector_id===id)+.5)/rows.length
  view.current=[angle+Math.PI,1.06,910]
  fall.current={angle,start:performance.now()/1000}
  setRunning(true)
 }
 const canvas=useRef(null),pins=useRef([]),drag=useRef(null),view=useRef([-.65,.87,1080])
 const [fallback,fail]=useState(false),[show,toggle]=useState(true)
 useEffect(()=>{
  const c=canvas.current
  let scene,frame,last=-100
  try{scene=quarry(c)}catch{}
  if(!scene){fail(true);return}
  function draw(t){
   frame=requestAnimationFrame(draw)
   if(t-last<32&&!drag.current)return
   last=t
   const [a,b,d]=view.current
   scene.draw(a,b,d*Math.max(1,1.15*c.clientHeight/(c.clientWidth||1)),t/1000,-48,fall.current)
   pins.current.forEach((el,i)=>{
    if(!el)return
    const [x,y]=scene.pin(i,rows.length)
    el.style.left=x+'%';el.style.top=y+'%'
   })
  }
  frame=requestAnimationFrame(draw)
  return ()=>{cancelAnimationFrame(frame);scene.dispose()}
 },[rows.length])
 if(fallback)return <div><p>WebGL unavailable · Schematic view · <a href="/talus.mp4?v=2">Watch flyover</a></p><Schematic {...{rows,select,id}}/></div>
 const zoom=f=>view.current[2]=clamp(view.current[2]*f,320,1800)
 return <div className="mx-card"><div className="mx-bar">
 <button onClick={()=>zoom(.8)}>Zoom +</button><button onClick={()=>zoom(1.25)}>Zoom −</button>
 <button onClick={()=>view.current=[-.65,1.56,1040]}>Overhead</button>
 <button onClick={()=>view.current=[-.65,.87,1080]}>Reset</button>
 <button onClick={()=>toggle(!show)}>{show?'Hide':'Show'} sectors</button>
 <button disabled={running} onClick={release}>{running?'Illustrative rockfall · '+id:'Simulate rockfall'}</button></div>
 <div style={{position:'relative',overflow:'hidden',borderRadius:14,height:'clamp(340px,55vh,620px)'}}>
 <canvas ref={canvas} style={{width:'100%',height:'100%',touchAction:'none',cursor:'grab'}} aria-label="Illustrative open pit. Drag to orbit." tabIndex={0}
 onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight')view.current[0]+=e.key==='ArrowLeft'?-.12:.12}}
 onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY,...view.current]}}
 onLostPointerCapture={()=>drag.current=null}
 onPointerMove={e=>{if(drag.current){const [x,y,a,b]=drag.current;view.current[0]=a+(e.clientX-x)*.007;view.current[1]=clamp(b+(e.clientY-y)*.006,.19,1.56)}}}/>
 {rain>0&&<div className="rainFX" style={{opacity:Math.min(.8,rain/100)}}/>}
 {rows.map((s,i)=><button key={s.sector_id} ref={el=>pins.current[i]=el} onClick={()=>select(s.sector_id)} title={s.ml_risk_label}
 style={{display:show&&!running?'block':'none',position:'absolute',transform:'translate(-50%,-50%)',border:'2px solid '+(colors[s.ml_risk_label]||'#fff'),background:'#111927ed',color:'white',padding:'5px 8px',boxShadow:id===s.sector_id?'0 0 0 3px white':'0 4px 8px #0007'}}>{s.sector_id}</button>)}</div>
 <p>Drag to orbit · Select a sector for readings. Illustrative terrain and rockfall paths only. No surveyed locations or runout predictions.</p></div>
}
