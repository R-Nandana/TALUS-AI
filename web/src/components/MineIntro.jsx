import {useEffect,useRef,useState} from 'react'
import {Volume2,VolumeX,Pause,Play} from 'lucide-react'
import './intro.css'

const tau=Math.PI*2
const {sin,cos}=Math
function soundtrack(){
 const ctx=new AudioContext()
 const master=ctx.createGain()
 master.gain.value=.0001
 master.connect(ctx.destination)
 master.gain.exponentialRampToValueAtTime(.32,ctx.currentTime+.45)
 function note(hz,volume,duration,delay=0){
  const osc=ctx.createOscillator(),gain=ctx.createGain(),start=ctx.currentTime+delay
  osc.frequency.value=hz
  osc.connect(gain).connect(master)
  gain.gain.setValueAtTime(.0001,start)
  gain.gain.exponentialRampToValueAtTime(volume,start+(duration>5?1.2:.04))
  gain.gain.exponentialRampToValueAtTime(.0001,start+duration)
  osc.start(start);osc.stop(start+duration)
 }
 function chord(){
  ;[73.42,110,146.83,147.15,220].forEach((f,i)=>note(f,.16-i*.022,10))
 }
 function ping(){note(587.33,.15,1.5);note(880,.07,1.6,.17);note(1174.66,.04,1.2,.42)}
 chord();ping()
 const loop=setInterval(chord,6900)
 return {ctx,ping,stop(){clearInterval(loop);master.gain.cancelScheduledValues(ctx.currentTime);master.gain.setTargetAtTime(.0001,ctx.currentTime,.03);setTimeout(()=>ctx.close(),160)}}
}

export default function MineIntro(){
 const ref=useRef(null),audio=useRef(null),clock=useRef(0)
 const [sound,setSound]=useState(false),[error,report]=useState(false)
 const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
 function mute(){audio.current?.stop();audio.current=null;setSound(false)}
 async function toggle(){
  if(audio.current)return mute()
  try{
   report(false)
   const device=soundtrack()
   audio.current=device
   await device.ctx.resume()
   if(audio.current===device)setSound(true)
  }catch{mute();report(true)}
 }
 useEffect(()=>{
  function hide(){if(document.hidden)mute()}
  document.addEventListener('visibilitychange',hide)
  return ()=>{document.removeEventListener('visibilitychange',hide);audio.current?.stop()}
 },[])
 useEffect(()=>{
  const canvas=ref.current,c=canvas.getContext('2d')
  let frame,last=0,aim=0,pan=0
  const move=e=>aim=(e.clientX-canvas.getBoundingClientRect().left)/canvas.clientWidth-.5
  const reset=()=>aim=0
  canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerleave',reset)
  const rings=Array.from({length:46},(_,i)=>Array.from({length:161},(_,j)=>{
   const a=j*tau/160,r=(58+i*4.65)*(1+.067*sin(3*a)+.045*cos(5*a)+.022*sin(9*a)+.009*cos(19*a+i*.13))
   return [r*cos(a),.84*r*sin(a),105-11*Math.floor(i/4)-i*.47+sin(3*a+i*.08)*3]
  }))
  function draw(now){
   if(!paused)frame=requestAnimationFrame(draw)
   if(last&&now-last<32)return
   const prev=clock.current
   if(!paused&&last)clock.current+=Math.min(.09,(now-last)/1000)
   last=now
   const t=clock.current
   if(Math.floor(prev/6)!==Math.floor(t/6))audio.current?.ping()
   const px=Math.min(2,devicePixelRatio),w=Math.round(canvas.clientWidth*px),h=Math.round(canvas.clientHeight*px)
   if(!w||!h)return
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   c.setTransform(w/720,0,0,h/600,0,0);c.clearRect(0,0,720,600)
   pan+=(aim-pan)*.06
   const yaw=t*.09+pan*.9,pitch=.64+.07*sin(t*.35)
   for(let i=1;i<136;i++){
    c.fillStyle='rgba(187,210,255,'+(.34+.25*sin(t+i))+')'
    c.fillRect((i*439.37+t*1.8)%720,(i*i*93.7)%600,1.8,1.8)
   }
   // Distant ridges rise into the first sweep. Keep reduced-motion mode fully assembled.
   const reveal=paused?1:Math.min(1,t/2.4)
   for(let k=0;k<3;k++){
    c.beginPath();c.moveTo(0,380)
    for(let x=0;x<=720;x+=3){
     const u=x+12*k+pan*20*(k+1)
     const height=92+50*cos(u*.013)+30*cos(.033*u+k)+13*sin(.081*u)+7*sin(.32*u)
     c.lineTo(x,300-reveal*(height+60-34*k))
    }
    c.lineTo(720,380);c.closePath()
    const shade=c.createLinearGradient(0,50,0,380)
    shade.addColorStop(0,['#e49c65','#9b754d','#425653'][k]);shade.addColorStop(1,'#11191a00')
    c.fillStyle=shade;c.fill()
   }
   for(let j=1;j<44;j++){
    const y=(t*(35+j%12)+j*117)%410
    c.fillStyle='rgba(255,186,103,'+(.55*sin(y/410*Math.PI))+')'
    c.fillRect(j*73%720+sin(t+j)*4,y,1+j%3,2+j%3)
   }
   c.translate(360,320)
   c.globalAlpha=.12+.88*reveal
   function project([x,z,y]){
    const u=x*cos(yaw)-z*sin(yaw),v=x*sin(yaw)+z*cos(yaw)
    return [u,v*sin(pitch)+y*cos(pitch)]
   }
   function line(points,color,width=1){
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=width;c.stroke()
   }
   for(let j=0;j<3;j++){
    c.beginPath();c.ellipse(0,0,309+j*17,188+j*13,-.18,0,tau)
    c.strokeStyle='#98c7c033';c.lineWidth=1;c.setLineDash(j===1?[2,9]:[]);c.stroke()
   }
   c.setLineDash([])
   const mesh=rings.map(r=>r.map(project))
   for(let j=0;j<160;j+=2)line(mesh.map(r=>r[j]),'#8ecfff36')
   const sweep=(t%6)/6*60-6
   mesh.forEach((r,i)=>{
    const pulse=Math.max(0,1-Math.abs(sweep-i)/5)
    line(r,i%4===3?'#ffb681':i<16?'#ff945caf':'#76cbb780',i%4===3?1.7:.85)
    if(pulse)line(r,'rgba(142,255,249,'+pulse+')',2.4)
   })
   for(let i=0;i<10;i++){
    const [x,y]=mesh[40][i*16],hot=i===3,color=hot?'#ff995b':'#a4faff'
    c.strokeStyle=color;c.fillStyle=color;c.lineWidth=1.4
    c.beginPath();c.arc(x,y,4,0,tau);c.fill()
    c.globalAlpha=.6+.3*sin(t*3+i)
    c.beginPath();c.arc(x,y,10+3*sin(t*3+i),0,tau);c.stroke();c.globalAlpha=1
    if(hot){
     line([[x,y],[x,y-60],[x+18,y-78]],color)
     c.fillStyle='#13182c';c.fillRect(x+18,y-93,57,30)
     c.font='bold 18px monospace';c.fillStyle=color;c.fillText('S4',x+35,y-72)
    }
   }
  }
  draw(performance.now())
  const resize=()=>{if(paused){last=0;draw(performance.now())}}
  window.addEventListener('resize',resize)
  return ()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',resize);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerleave',reset)}
 },[paused])
 return <div className="talusScene">
  <canvas ref={ref} aria-label="Animated open-pit contours with ten simulated sectors and a moving scan"/>
  <div className="scanCaption">OPEN PIT &nbsp; / &nbsp; SIMULATED SCAN</div>
  <div className="scanControls">
   <button onClick={toggle} aria-pressed={sound}>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}{sound?'Mute sound':'Enable sound'}</button>
   <button aria-label={paused?'Resume animation':'Pause animation'} onClick={()=>pause(!paused)}>{paused?<Play size={17}/>:<Pause size={17}/>}</button>
  </div>
  {error&&<small role="status">Audio unavailable in this browser</small>}
 </div>
}
