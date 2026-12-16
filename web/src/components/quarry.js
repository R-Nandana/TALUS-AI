import * as T from 'three';

const {sin,cos,PI,max,min}=Math;
const tau=2*PI;
function point(a,r,y){
 const d=r*(1+.065*cos(3*a)+.045*sin(5*a)+.019*cos(9*a));
 return new T.Vector3(d*cos(a)+.08*r,y,d*sin(a)*.78);
}
export function quarry(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
 if(!gl)return null;
 const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true});
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(43,1,1,6000);
 scene.background=new T.Color(0xb6cede);
 scene.fog=new T.FogExp2(0xe7d9c8,.00046);
 scene.add(new T.HemisphereLight(0xfff7e8,0x95889d,1.42));
 const sun=new T.DirectionalLight(0xffe2b3,2.55);
 sun.position.set(-450,410,190);scene.add(sun);
 let seed=831;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const grain=new Uint8Array(256*256*4);
 for(let i=0;i<grain.length;i+=4){
  const v=125+rand()*130;
  grain.set([v,v,v,255],i);
 }
 const tex=new T.DataTexture(grain,256,256);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;tex.needsUpdate=true;
 const xyz=[],rgb=[],uv=[];
 function tri(a,b,c,color){
  const tint=new T.Color(color).multiplyScalar(.8+rand()*.33);
  for(const p of [a,b,c]){
   xyz.push(p.x,p.y,p.z);rgb.push(tint.r,tint.g,tint.b);uv.push((p.x+p.y*.3)/42,(p.z+p.y*.5)/42);
  }
 }
 function band(a,b,color){
  for(let i=1;i<a.length;i++){
   tri(a[i-1],a[i],b[i],color);tri(a[i-1],b[i],b[i-1],color);
  }
 }
 const ring=fn=>Array.from({length:241},(_,i)=>fn((i%240)*tau/240));
 let rim=ring(a=>point(a,350,0)),prev=rim;
 for(let k=1;k<=72;k++){
  const r=350+k*15;
  const next=ring(a=>point(a,r,min(1,(r-350)/190)*max(0,16+22*sin(4*a+r*.015)+11*cos(a*12-r*.03)+rand()*7)+max(0,r-600)*(.14+.09*sin(6*a)+.045*cos(19*a)+.03*rand())));
  band(prev,next,k<9?0xab8965:k<22?0x897b58:0x756f5f);prev=next;
 }
 prev=rim;
 const strata=[0x935e42,0xb17950,0x824e36,0x9c6e52,0x786052,0x916544,0x764d3b,0x886651,0x685445,0x825948,0x655249,0x715848];
 for(let k=0;k<12;k++){
  for(let j=1;j<=4;j++){
   const next=ring(a=>point(a,350-k*24-j*3+(rand()-.5)*3,-k*13-j*3.25+rand()*.95));
   band(prev,next,strata[k]);prev=next;
  }
  const ledge=ring(a=>point(a,326-k*24,-13*(k+1)+rand()*.35));
  band(prev,ledge,0xc5986a);prev=ledge;
 }
 band(prev,ring(a=>point(a,0,-156)),0x28747a);
 // A continuous ramp spans four turns, crossing three benches per turn.
 function road(t,w=0){
  const k=12*t;
  return point(t*tau*4+.4,350-24*k+w, min(2,-13*k+8));
 }
 const lane=w=>Array.from({length:641},(_,i)=>road(i/640,w));
 band(lane(-8),lane(8),0xdab482);
 band(lane(-8),lane(-8).map(p=>p.add(new T.Vector3(0,-20,0))),0x91634a);
 for(const w of [-5,4])band(lane(w).map(p=>{p.y+=.18;return p}),lane(w+1).map(p=>{p.y+=.18;return p}),0xb18c62);
 const geometry=new T.BufferGeometry();
 for(const [key,array,n] of [['position',xyz,3],['color',rgb,3],['uv',uv,2]])geometry.setAttribute(key,new T.Float32BufferAttribute(array,n));
 geometry.computeVertexNormals();
 scene.add(new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:tex})));
 const boxGeometry=new T.BoxGeometry(), materials=new Map();
 function box(group,c,x,y,z,w,h,d){
  if(!materials.has(c))materials.set(c,new T.MeshLambertMaterial({color:c}));
  const o=new T.Mesh(boxGeometry,materials.get(c));o.scale.set(w,h,d);o.position.set(x,y,z);group.add(o);return o;
 }
 for(let i=0;i<8;i++){
  const x=400+i%4*20,z=35+Math.floor(i/4)*45;
  box(scene,0xc0a584,x,1,z,22,3,46);
  box(scene,0xd1cbbe,x,6,z,14,8,31);
  box(scene,i%3?0x68747a:0xbd5935,x,10,z,15,1,32);
 }
 const trucks=Array.from({length:9},(_,i)=>{
  const g=new T.Group();scene.add(g);
  box(g,0x302824,0,2,0,6,2,11);
  box(g,0xffac14,0,4,-1.8,7,3,8);
  box(g,0xffce48,0,5,3.7,6,4,3);
  box(g,0x193445,0,5.8,5.3,5,1.6,.3);
  for(const x of [-3,3])for(const z of [-4,3])box(g,0x222326,x,1.7,z,1.6,3.4,3.6);
  return g;
 });
 // Excavators on the upper haul road
 const booms=[.053,.169,.235].map(t=>{
  const g=new T.Group();g.position.copy(road(t));g.lookAt(road(t+.001));scene.add(g)
  box(g,0x272527,0,1,0,7,2,10)
  box(g,0xf4a522,0,3,0,7,3,8)
  box(g,0x243238,-2,6,1,3,4,4)
  const boom=new T.Group();g.add(boom);boom.position.set(1,4,1)
  box(boom,0xfdb927,0,4,5,1.6,2,14).rotation.x=-.74
  box(boom,0xfdb927,0,4,12,1.3,10,1.6).rotation.x=-.36
  box(boom,0x36312b,0,-1,14,4,3,3)
  return boom
 })
 const debris=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshLambertMaterial({color:0xff7535,emissive:0x612309}),42)
 debris.frustumCulled=false;scene.add(debris)
 const dummy=new T.Object3D()
 return {
  draw(yaw,pitch,distance,time,focus=-48,fall=null){
   const w=canvas.clientWidth,h=canvas.clientHeight;
   if(!w||!h)return;
   const pixel=Math.min(1.6,window.devicePixelRatio);
   if(canvas.width!==Math.floor(w*pixel)||canvas.height!==Math.floor(h*pixel))renderer.setSize(Math.floor(w*pixel),Math.floor(h*pixel),false);
   camera.aspect=w/h;camera.updateProjectionMatrix();
   camera.position.set(distance*cos(pitch)*cos(yaw),focus+distance*sin(pitch),distance*cos(pitch)*sin(yaw));camera.lookAt(0,focus,0);
   trucks.forEach((g,i)=>{const t=.02+(i*.101+time*.0009)%.94;g.position.copy(road(t));g.lookAt(road(t+.0005))});
   booms.forEach((b,i)=>b.rotation.x=.16*sin(time+i))
   debris.visible=!!fall && time>=fall.start && time-fall.start<8
   if(debris.visible){
    for(let i=0;i<42;i++){
     const t=max(0,time-fall.start-i*.035),u=min(1,t*t/(22+i*.24))
     const a=fall.angle+sin(91*i)*(.025+.16*u)
     const bounce=Math.abs(sin(4*t+i*.1))*15*(1-u)
     dummy.position.copy(point(a,346-272*u,9-145*u+bounce))
     dummy.rotation.set(t*4,i+t*2,i);dummy.scale.setScalar(t>0?3+i%5:0)
     dummy.updateMatrix();debris.setMatrixAt(i,dummy.matrix)
    }
    debris.instanceMatrix.needsUpdate=true
   }
   renderer.render(scene,camera);
  },
  pin(i,n){
   const p=point((i+.5)*tau/n,290,-10).project(camera);
   return [(1+p.x)*50,(1-p.y)*50];
  },
  dispose(){debris.dispose();debris.geometry.dispose();debris.material.dispose();geometry.dispose();tex.dispose();boxGeometry.dispose();materials.forEach(m=>m.dispose());scene.children.find(o=>o.geometry===geometry)?.material.dispose();renderer.dispose()}
 };
}
