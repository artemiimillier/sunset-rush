import * as T from 'three'
import {V,C,TAU,rng,texture,geometry,add,vertexShader,common} from './scene-kit.js'
import {FINISH} from './physics.js'
const mid=FINISH/2,end=FINISH+210,length=FINISH+420
const mobile=Math.min(innerWidth,innerHeight)<680

function horizon(scene,vars){
  const sky=add(scene,new T.SphereGeometry(325,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:vars,defines:mobile?{SMALL_SKY:1}:{},vertexShader,fragmentShader:common+`
    float blob(vec2 q,vec2 c,float r){vec2 e=q-c;return exp(-dot(e,e)/(r*r));}
    // One jittered point star per cell: x = intensity, y = per-star random.
    vec2 starField(vec2 p,float sc,float thr,float sharp,float lat){
      vec2 g=p*sc,id=floor(g);
      float h=n(id+.5),k=n(id+vec2(71.5,23.5));
      vec2 e=fract(g)-.5-(fract(h*vec2(91.7,173.3))-.5)*.6;
      e.x*=lat;
      return vec2(step(thr,h)*exp(-dot(e,e)*sharp)*(.1+.9*k*k*k),k);
    }
    void main(){
      vec3 d=normalize(wp-cameraPosition);
      if(d.y<-.028){
        gl_FragColor=vec4(.019,.013,.067,1.);
        #include <colorspace_fragment>
        return;
      }
      float y=max(0.,d.y);
      float dist=length(d-sun);
      float glowK=exp(-dist*1.7);
      // Indigo zenith, cool blue mid sky, violet and magenta at the horizon.
      vec3 sky=mix(vec3(.2,.115,.4),vec3(.05,.075,.22),smoothstep(0.,.19,y));
      sky=mix(sky,vec3(.014,.02,.078),smoothstep(.12,.62,y));
      sky+=vec3(.22,.04,.15)*exp(-y*15.)*(.6+.4*d.x);
      sky+=vec3(.045,.085,.17)*exp(-dist*2.3);
      // Domain-warped cloud wisps, shaded by sampling density toward the moon.
      vec2 drift=vec2(time*.006,0.);
      vec2 uv=d.xz/(y+.14)*vec2(.9,.55)+drift;
      float w=soft(uv*.6+3.7);
      vec2 cu=uv+(w-.5)*1.3;
      float thr=.5+.15*soft(uv*.21+11.);
      float f=soft(cu)*.5+soft(cu*2.3+w)*.27+soft(cu*5.1)*.15+soft(cu*11.3)*.08;
      vec2 lp=sun.xz/(max(sun.y,0.)+.14)*vec2(.9,.55)+drift-uv;
      vec2 cl=cu+normalize(lp+1e-4)*.2;
      #ifdef SMALL_SKY
      float f2=soft(cl)*.65+.175;
      #else
      float f2=soft(cl)*.5+soft(cl*2.3+w)*.27+.115;
      #endif
      float dens=smoothstep(thr,thr+.27,f),dens2=smoothstep(thr,thr+.27,f2);
      float rim=clamp(dens-dens2,0.,1.),shade=clamp(dens2-dens,0.,1.);
      float fade=smoothstep(0.,.06,y)*(1.-.5*smoothstep(.3,.85,y))*mix(.3,1.,smoothstep(.07,.3,dist));
      vec3 cloud=mix(vec3(.075,.085,.2),vec3(.03,.035,.1),dens);
      cloud=mix(cloud,vec3(.24,.11,.34),exp(-y*9.));
      cloud*=1.-.45*shade;
      cloud+=vec3(.6,.7,.95)*rim*(.3+1.3*glowK)+vec3(.35,.45,.75)*dens*(1.-dens)*glowK*1.4;
      float alpha=dens*fade*.9;
      sky=mix(sky,cloud,alpha);
      // Distant cloud bank on the horizon with a moonlit crest.
      vec2 hd=normalize(d.xz+1e-5)*3.;
      float bh=.015+.085*soft(hd*1.1+5.)*soft(hd*2.7+1.)+.014*soft(hd*8.);
      float bank=1.-smoothstep(bh-.014,bh,y);
      vec3 bc=mix(vec3(.2,.09,.3),vec3(.3,.2,.47)+vec3(.25,.3,.4)*glowK,smoothstep(bh-.035,bh,y));
      sky=mix(sky,bc,bank*.75);
      alpha=max(alpha,bank);
      // Stars at three scales, denser along a faint galactic band.
      vec2 sp=vec2(atan(d.x,d.z),asin(clamp(d.y,-1.,1.)));
      float lat=sqrt(max(0.,1.-d.y*d.y));
      float bd=dot(d,normalize(vec3(.62,.3,-.72)));
      float band=exp(-bd*bd*13.);
      float vis=smoothstep(.02,.22,y)*(1.-alpha)*(1.-.8*exp(-dist*5.));
      vec2 s1=starField(sp,52.,.972,230.,lat),s2=starField(sp+7.3,118.,.95,58.,lat);
      #ifdef SMALL_SKY
      vec2 s3=vec2(0.);
      #else
      vec2 s3=starField(sp+3.1,205.,.93,20.,lat);
      #endif
      vec3 tint=mix(vec3(1.,.8,.62),vec3(.68,.84,1.),fract(s1.y*7.3));
      float tw=.82+.18*sin(time*2.3+290.*s1.y);
      sky+=vis*(tint*s1.x*1.5*tw+vec3(.85,.9,1.)*s2.x*.85*(.5+band)+vec3(.7,.78,1.)*s3.x*.5*(.2+1.4*band));
      sky+=vec3(.03,.035,.075)*band*(.4+w)*vis;
      // Full moon: tight halo, crisp limb, maria, ray craters, limb darkening.
      sky+=vec3(.2,.3,.46)*exp(-dist*11.);
      const float R=.058;
      if(dist<R){
        vec3 rt=normalize(cross(sun,vec3(0.,1.,0.))+vec3(1e-4,0.,0.)),up=cross(rt,sun);
        vec2 q=vec2(dot(d,rt),dot(d,up))/R;
        float r2=min(dot(q,q),1.),mu=sqrt(1.-r2);
        vec2 s=q*(1.+.2*r2+.35*r2*r2);
        float nz=soft(s*5.+20.)*.6+soft(s*13.+7.)*.4;
        float fine=soft(s*34.)*.6+soft(s*80.)*.4;
        float m=blob(q,vec2(-.28,.5),.3)+blob(q,vec2(.24,.45),.2)+blob(q,vec2(.44,.16),.22)
          +.9*blob(q,vec2(.77,.3),.1)+.8*blob(q,vec2(.68,-.08),.14)+.8*blob(q,vec2(.5,-.28),.09)
          +.85*blob(q,vec2(-.66,.18),.33)+.85*blob(q,vec2(-.2,-.38),.2)+.8*blob(q,vec2(-.55,-.42),.11)
          +.6*blob(q,vec2(-.02,.8),.13);
        float mare=smoothstep(.3,.75,m+(nz-.5)*.55);
        vec3 col=mix(vec3(.99,.975,.93),vec3(.5,.54,.63),mare*.9);
        col*=.88+.24*fine;
        vec2 ty=q-vec2(-.1,-.72);
        float tl=length(ty),ta=atan(ty.y,ty.x);
        float rays=pow(.5+.5*sin(ta*9.+2.*sin(ta*4.)),5.)*exp(-tl*2.6)*.3;
        col+=vec3(.2)*(exp(-tl*tl*900.)*1.2+rays+blob(q,vec2(-.33,.15),.05)+.8*blob(q,vec2(-.6,.13),.035)+.9*blob(q,vec2(-.68,.4),.03));
        col*=.78+.22*pow(mu,.6);
        sky=mix(sky,min(col,vec3(1.1)),1.-smoothstep(R-.0016,R,dist));
      }
      sky+=.005*(n(gl_FragCoord.xy)-.5);
      gl_FragColor=vec4(pow(max(vec3(.001),sky),vec3(2.2)),1.);
      #include <colorspace_fragment>
    }`
  }))
  // Draw only the unobstructed sky pixels after opaque geometry has filled depth.
  sky.renderOrder=90
  return sky
}
function palm(rand){
 const p=[],col=[],idx=[]
 function vertex(pt,c){
   const i=p.length/3
   p.push(pt.x,pt.y,pt.z);col.push(c.r,c.g,c.b);return i
 }
 const bend=rand()*2.2-1.1,lean=rand()*1.8-1
 const axis=t=>V(bend*t*t,t*9,lean*t)
 const rings=mobile?11:21,segments=mobile?9:15
 for(let i=0;i<rings;i++){
   const t=i/(rings-1),c=C(i%2?0x76504c:0xa87255)
   let r=.158+(1-t)*.09+(i%2?.014:0)+.07*Math.pow(1-t,15)
   for(let j=0;j<7;j++){
     let a=j*TAU/7,pt=axis(t).add(V(Math.cos(a)*r,0,Math.sin(a)*r))
     let id=vertex(pt,c),next=id+(j===6?-6:1)
     if(i)idx.push(id-7,id,next,next,next-7,id-7)
   }
 }
 const top=axis(1)
 for(let k=0;k<16;k++){
   let a=k*2.399+rand()*.32,u=V(Math.cos(a),0,Math.sin(a)),v=V(-u.z,0,u.x)
   const tier=k/16,L=2.1+tier*1.25+rand()*.9,drop=.9-tier*1.72+rand()*.23
   const c=C([0x155f51,0x19555a,0x255548,0x255b4c,0x38855d][k%5]).multiplyScalar(1.3-tier*.6)
   const frond=t=>top.clone().addScaledVector(u,t*L).add(V(0,Math.sin(t*2.9)*(.93+tier*.75)+t*drop*2.1,0))
   for(let j=0;j<segments;j++){
     const t=j/segments,w=Math.pow(Math.sin(Math.PI*(t+.024)),.68)*(.35+tier*.2),left=frond(t),right=frond(t+1/segments)
     for(let s of [-1,1]){
       let tint=c.clone().multiplyScalar(.73+rand()*.43)
       let p0=vertex(left,tint),p1=vertex(right,tint)
       let tip=frond(t+1.1/segments).addScaledVector(v,w*s).add(V(0,-w*(.56+rand()*.55),0))
       let n=vertex(tip,tint)
       let k=vertex(tip.clone().addScaledVector(u,.14+rand()*.055).add(V(0,-.076,0)),tint)
       idx.push(p0,p1,n,n,p1,k)
     }
   }
 }
 return geometry(p,idx,null,col)
}
function signs(scene,rand){
 const p=[],idx=[],uv=[]
 const lines=[
   ['СТАРТ','#ff3f91'],['ФИНИШ','#2ff4ea'],['HOTEL CORAL','#f767ab'],['OCEAN  CLUB','#29ffe8'],
   ['PARADISE','#ff7164'],['MIAMI   BEACH','#21dcff'],['MIRAGE','#ffd273'],['PALM   DRIVE','#eb46ab'],
   ['› › ›   JUMP   › › ›','#ff6d2c'],['≈   WAVES   ≈','#29d6ec'],['SUNSET   GP','#fe5288'],['VISTA','#40fbde']
 ]
 const tex=texture(1024,256*lines.length,(g,w,h)=>{
   lines.forEach(([word,c],i)=>{
     g.save();g.translate(0,256*i)
     let grad=g.createLinearGradient(0,0,w,256);grad.addColorStop(0,'#1c1732');grad.addColorStop(.68,'#230f3a');grad.addColorStop(1,'#111534')
     g.fillStyle=grad;g.fillRect(0,0,w,256)
     g.translate(512,128)
     g.shadowColor=c;g.shadowBlur=23
     g.strokeStyle=c;g.lineWidth=7;g.strokeRect(-490,-109,980,218)
     g.font='italic 1000 155px Arial Black, Arial, sans-serif';g.textAlign='center';g.textBaseline='middle'
     g.fillStyle=c;g.fillText(word,1,17,865);g.fillText(word,2,12,865)
     g.fillStyle='#fffbec';g.fillText(word,0,6,865)
     g.restore()
   })
 })
 function sign(index,x,y,z,w,h,ang){
   let a=p.length/3,dx=Math.cos(ang)*w*.5,dz=-Math.sin(ang)*w*.5
   let top=1-(index+.015)/lines.length,bot=1-(index+.985)/lines.length
   p.push(x-dx,y-h*.5,z-dz,x+dx,y-h*.5,z+dz,x+dx,y+h*.5,z+dz,x-dx,y+h*.5,z-dz)
   uv.push(.003,bot,.997,bot,.997,top,.003,top);idx.push(a,a+1,a+2,a,a+2,a+3)
 }
 function finish(){
   add(scene,geometry(p,idx,uv),new T.MeshBasicMaterial({map:tex,toneMapped:false}))
 }
 return {sign,finish}
}
function promenade(scene){
 const rand=rng(9092)
 const paving=texture(512,512,(g,w,h)=>{
   for(let j=0;j<12;j++)for(let i=-1;i<12;i++){
     const x=(i+j%2*.5)*w/12,y=j*h/12,u=rand()*11
     g.fillStyle='#594653';g.fillRect(x,y,44,44)
     g.fillStyle='#ebc9b8';g.fillRect(x+1.6,y+1.55,41,41)
     g.fillStyle=`rgb(${133+u},${109+u},${120+u})`;g.fillRect(x+2.6,y+2.5,40,40)
   }
   for(let j=0;j<14000;j++){
     g.fillStyle=j%2?'#ffffff1d':'#341e3123'
     g.fillRect(rand()*w,rand()*h,2,1.6)
   }
   for(let y of [15,196,305,488]){
     g.fillStyle='#412a41';g.fillRect(0,y,w,4)
     g.fillStyle='#e2b384';g.fillRect(0,y+3,w,2)
   }
 })
 paving.repeat.set(length/8,1)
 const pavement=new T.MeshLambertMaterial({map:paving})
 for(let s of [-1,1]){
   const plane=add(scene,new T.PlaneGeometry(length,8),pavement,mid,-.006,s*9.39)
   plane.rotation.x=-Math.PI*.5;plane.receiveShadow=true
 }
}
function beach(rand,b,panels){
 const {item,rod,box,cube}=b
 const pink=0xd249ff,blue=0x5bfdff,iron=0x2a233e
 const fronds=[palm(rand),palm(rand),palm(rand)]
 const leaves=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 box(0xe5a77e,mid,-.88,-10.65,length,1.52,10.8)
 box(0x956978,mid,-.85,45.21,length,1.5,79.8)
 for(let s of [-1,1]){
   const neon=s===1?blue:pink
   for(let y of [.23,.53,.85])box(y===.85?0xffead4:iron,mid,y,s*13.4,length,.065,.093)
   for(let i=-135;i<=end;i+=3.8)box(iron,i,.43,13.4*s,.08,.91,.08)
   for(let i=-123;i<=end;i+=12.62){
     let x=i+rand()*2.55,z=10.4+rand()*1.45
     if(s<0&&x>-22&&x<-8)x=x<-15?-6.5:-1.6
     const scale=.75+rand()*.67
     item(fronds[Math.floor(rand()*fronds.length)],leaves,0xffffff,x,-.18,z*s,scale,scale,scale,0,rand()*TAU,true,104)
     box(0x74617a,x,.16,z*s,1.15,.33,1.15)
     box(neon,x,.33,z*s,1.16,.045,1.16,true)
   }
   for(let i=-126;i<end;i+=26){
     const x=i+(s===1?7:0)
     if(x>-18&&x<10)continue
     const z=s*8.6
     rod(iron,V(x,0,z),V(x,7,z),.132)
     box(iron,x,.55,z,.31,1.1,.31)
     rod(iron,V(x,6.96,z),V(x,7.78,z-s*1.24),.146)
     rod(0x817692,V(x,7.78,z-s*1.24),V(x,7.78,z-s*3.1),.14)
     box(iron,x,7.74,z-s*3.23,.51,.21,1.46)
     box(0x9deaff,x,7.61,z-s*3.23,.46,.085,1.39,true)
     box(neon,x,5.51,z-s*.076,.087,2.1,.084,true)
     box(neon,x,2.45,z,.17,.13,.17,true)
   }
 }
 // White sailboats and twin hulls off the promenade.
 // Bellied triangular sail in mast-height units: tack A, head B, clew K (x,y pairs).
 const sailCloth=(A,B,K,belly,roach)=>{
   const p=[],idx=[],N=6,M=4
   for(let i=0;i<=N;i++){
     const v=i/N,r=roach*Math.sin(Math.PI*v)
     const lx=A[0]+(B[0]-A[0])*v,ly=A[1]+(B[1]-A[1])*v
     const ex=K[0]+(B[0]-K[0])*v+(K[0]-A[0])*r,ey=K[1]+(B[1]-K[1])*v+(K[1]-A[1])*r
     const chord=Math.hypot(ex-lx,ey-ly)
     for(let j=0;j<=M;j++){
       const u=j/M,a=i*(M+1)+j
       p.push(lx+(ex-lx)*u,ly+(ey-ly)*u,belly*chord*Math.sin(Math.PI*Math.pow(u,.8))*(1-.35*v))
       if(i&&j)idx.push(a-M-2,a-M-1,a,a-M-2,a,a-1)
     }
   }
   return geometry(p,idx)
 }
 const mainGeo=sailCloth([0,.13],[0,.97],[-.31,.135],.13,.12)
 const jibGeo=sailCloth([.34,.02],[0,.88],[-.05,.1],.17,0)
 const sailMat=new T.MeshLambertMaterial({side:T.DoubleSide})
 // Lofted hull: transom stern, flared midship, raked pointed bow, closed deck.
 const hullGeo=(()=>{
   const p=[],idx=[],N=10
   for(let i=0;i<=N;i++){
     const t=i/N,x=-1+2*t
     const w=Math.pow(Math.sin(Math.PI*(.16+.84*t)),.75)
     const sheer=.4+.22*t*t*t+.05*(1-t)*(1-t),keel=-.42*Math.sin(Math.PI*Math.min(1,.12+t*.95))
     const xd=x+.1*t*t
     p.push(xd,sheer,w, x,keel*.5,w*.8, x,keel,0, x,keel*.5,-w*.8, xd,sheer,-w)
     if(i){
       const a=i*5
       for(let j=0;j<4;j++)idx.push(a+j-5,a+j,a+j+1,a+j-5,a+j+1,a+j-4)
       idx.push(a-5,a-1,a+4,a-5,a+4,a)
     }
   }
   idx.push(0,1,2,0,2,3,0,3,4)
   return geometry(p,idx)
 })()
 const hullMat=new T.MeshLambertMaterial({side:T.DoubleSide})
 const spar=0xb9bdd6,cloth=0xcdd0e4
 for(let i=0;i<length/26;i++){
    const x=-169+rand()*(end+169),z=-25-rand()*91,k=.65+rand()*1.4
    if(x<0&&x>-92)continue
    const dir=rand()<.5?-1:1,ry=dir<0?Math.PI:0,wl=-1.45,deck=wl+.44*k
    const H=k*(8.6+rand()*2.2),mx=x+dir*.4*k,top=deck+H,thin=Math.max(.03,.022*k)
    const under=rand()<.36,lit=rand()<.45
    item(hullGeo,hullMat,[0xe9e4ee,0x1f3f66,0xe9e4ee,0x6d2a48][i%4],x,wl,z,3.8*k,1.1*k,1.2*k,0,ry)
    box(0xdcd8ea,x-dir*.5*k,deck+.15*k,z,2.4*k,.32*k,1.02*k)
    box(lit?0xffc98a:0x1c2740,x-dir*.5*k,deck+.19*k,z,2*k,.1*k,1.05*k,lit)
    rod(spar,V(mx,deck,z),V(mx,top,z),.07*k)
    rod(spar,V(mx,deck+.13*H,z),V(mx-dir*.31*H,deck+.13*H,z),.05*k)
    rod(iron,V(mx,deck+.88*H,z),V(mx+dir*.34*H,deck+.02*H,z),thin)
    rod(iron,V(mx,top,z),V(x-dir*3.7*k,deck+.05*k,z),thin)
    rod(spar,V(mx,deck+.58*H,z-.45*k),V(mx,deck+.58*H,z+.45*k),thin*1.3)
    for(const e of [-1,1]){
      rod(iron,V(mx,deck+.93*H,z),V(mx,deck+.58*H,z+e*.45*k),thin)
      rod(iron,V(mx,deck+.58*H,z+e*.45*k),V(mx,deck,z+e*1.05*k),thin)
    }
    if(under){
      item(mainGeo,sailMat,[0xc9cde6,0xd9b9c0,0xbfd3e0][i%3],mx,deck,z,H,H,H,0,ry)
      item(jibGeo,sailMat,0xd3d6ea,mx,deck,z,H,H,H,0,ry)
    }else{
      rod(cloth,V(mx-dir*.02*H,deck+.146*H,z),V(mx-dir*.29*H,deck+.146*H,z),.1*k)
      rod(cloth,V(mx+dir*.05*H,deck+.75*H,z),V(mx+dir*.31*H,deck+.1*H,z),.045*k)
    }
    box(0xfff1c9,mx,top+.1*k,z,.16*k,.16*k,.16*k,true)
 }
 // Night curtain-wall: dark glass, per-floor occupancy, runs of lit rooms, blinds, mullions.
 const curtain=(cols,rows)=>new T.MeshBasicMaterial({map:texture(512,1024,(g,w,h)=>{
   let grad=g.createLinearGradient(0,0,0,h)
   grad.addColorStop(0,'#3a3868');grad.addColorStop(.5,'#1f2245');grad.addColorStop(1,'#131a36')
   g.fillStyle=grad;g.fillRect(0,0,w,h)
   const cw=w/cols,ch=h/rows
   for(let j=0;j<rows;j++){
     const y=j*ch,floor=rand(),lit=.04+floor*floor*.3
     if(floor<.07){
       g.fillStyle='#0c0f22';g.fillRect(0,y+ch*.12,w,ch*.76)
     }else for(let i=0,run=0;i<cols;i++){
       const x=i*cw,r=rand()
       if(run>0)run--
       else if(rand()<lit)run=1+Math.floor(rand()*3)
       g.fillStyle=run>0?(r<.55?'#ffd08f':r<.8?'#ffb26e':r<.93?'#a9dcff':'#ff86d3'):(r<.5?'#93a4ee26':'#c79bf01c')
       g.fillRect(x+cw*.12,y+ch*.2,cw*.76,ch*.56)
       if(run>0&&r>.4){g.fillStyle='#1a1630aa';g.fillRect(x+cw*.12,y+ch*.2,cw*.76*rand()*.6,ch*.56)}
     }
     g.fillStyle='#8f86c040';g.fillRect(0,y,w,ch*.1)
   }
   for(let i=0;i<cols;i++){
     g.fillStyle=i%4?'#0d1024b0':'#5d5a9455'
     g.fillRect(i*cw-(i%4?1:2),0,i%4?2:4,h)
   }
 })})
 const glass=curtain(10,24),glassFine=curtain(16,44)
 const tints=[0xffdcd1,0xd3cfea,0xb7afca,0xd6e9ff]
 const slab=(mat,tint,x,y0,y1,z,w,d)=>item(cube,mat,tint,x,(y0+y1)/2,z,w,y1-y0,d)
 const beacon=(x,y,z,len)=>{
   box(iron,x,y+len/2,z,.24,len,.24)
   box(0xff3063,x,y+len+.2,z,.5,.5,.5,true)
 }
 function tower(x,z,w,h,d,side){
   const tint=tints[Math.floor(rand()*4)],mat=h>34?glassFine:glass
   const neon=rand()<.5?pink:blue,top=h-2,f=-side
   const kind=h<20?3:Math.floor(rand()*3)
   if(kind===0){
     // Art-deco setbacks with a spire.
     const a=top*(.5+rand()*.16),b=top*(.8+rand()*.08)
     slab(mat,tint,x,-2,a,z,w,d)
     box(0x3a2f52,x,a+.3,z,w+.9,.6,d+.9)
     slab(mat,tint,x,a+.6,b,z,w*.72,d*.74)
     box(0x3a2f52,x,b+.3,z,w*.72+.8,.6,d*.74+.8)
     slab(mat,tint,x,b+.6,top,z,w*.44,d*.5)
     box(0x4a3a62,x,top+.4,z,w*.44+.7,.8,d*.5+.7)
     if(rand()<.35)box(neon,x,a+.72,z,w+1,.2,d+1,true)
     if(h>30)beacon(x,top+.8,z,h*.14)
   }else if(kind===1){
     // Slender point tower with corner piers and a stepped crown.
     const W=w*.66,D=d*.6
     slab(mat,tint,x,-2,top,z,W,D)
     for(const e of [-1,1])box(0x2b2545,x+e*W*.5,top/2-1,z+f*D*.5,.7,top+2,.7)
     box(0x3a2f52,x,top+.5,z,W+1,1,D+1)
     box(0x55406e,x,top+2.6,z,W*.7,3.2,D*.7)
     box(0x6a5486,x,top+5.1,z,W*.4,1.8,D*.4)
     if(rand()<.45)box(neon,x,top+1.1,z,W+1.15,.22,D+1.15,true)
     if(h>40)beacon(x,top+6,z,h*.1)
   }else if(kind===2){
     // Twin towers joined by a lit skybridge.
     const W=w*.44,gap=w*.33,low=top*(.76+rand()*.16),D=d*.7,by=low*(.55+rand()*.2)
     slab(mat,tint,x-gap,-2,top,z,W,D)
     slab(mat,tint,x+gap,-2,low,z,W,D)
     box(0x57415e,x-gap,top+.4,z,W+.8,.8,D+.8)
     box(0x57415e,x+gap,low+.4,z,W+.8,.8,D+.8)
     box(0x644964,x-gap,top+1.6,z,W*.6,1.8,D*.6)
     box(0x4a3f66,x,by,z,2*gap-W+.4,2.4,D*.36)
     box(0xffc793,x,by,z,2*gap-W,.7,D*.38,true)
     if(rand()<.3)box(neon,x+gap,low+.9,z,W+.9,.2,D+.9,true)
     if(h>45)beacon(x-gap,top+2.5,z,6)
   }else{
     // Low hotel block with a roof pavilion.
     slab(glass,tint,x,-2,top,z,w,d)
     box(0x57415e,x,top+.4,z,w+1,.83,d+1)
     box(0x644964,x,top+1.5,z,w*.6,2.2,d*.6)
     if(rand()<.3)box(neon,x,top-.6,z,w+.6,.25,d+.7,true)
   }
 }
 for(let i=-210;i<end+96;i+=13+rand()*13){
   for(const side of [-1,1]){
     const s=Math.sin(i*.029),z=side<0?-156-rand()*22:42+rand()*35
     const w=9+rand()*12,d=13+rand()*14,r=rand(),hero=rand()<.16,lift=rand()
     // Skyline dips toward the open moon gaps and rises into downtown clusters.
     if(side<0&&(i<-70||s>.84))continue
     const open=side<0?Math.min(1,(.84-s)/.7):1,cluster=.5+.5*Math.sin(i*.0173+side*1.9)
     const h=(8+Math.pow(r,1.7)*(side===1?62:50)*(.4+.6*cluster))*(.45+.55*open)+(hero?(16+lift*(side===1?16:26))*open:0)
     if(side<0){
       box(0x452a45,i,-1.23,z,w*1.72,1.65,d+19)
       box(0xed9582,i,-.47,z+5,w*1.74,.23,d+11)
       box(0x664460,i-.13*w,-.05,z+10,w*1.03,4.29,d*.82)
       box(0x493856,i-.13*w,2.23,z+10,w*1.1,.42,d*.92)
       box(0xffbf92,i-.13*w,.85,z+10,w*1.07,.36,d*.86,true)
     }
     tower(i,z,w,h,d,side)
   }
 }
 // Hazy far district: dim, blue-shifted silhouettes for atmospheric depth.
 const haze=[0x55528a,0x4a4b80,0x5d4f8c]
 for(let i=-260;i<end+144;i+=15+rand()*17){
   for(const side of [-1,1]){
     const s=Math.sin(i*.029),z=side<0?-235-rand()*45:105+rand()*40
     const w=10+rand()*16,r=rand(),cap=rand(),tint=haze[Math.floor(rand()*3)]
     if(side<0&&s>.86)continue
     const open=side<0?Math.min(1,(.86-s)/.6):1,cluster=.5+.5*Math.sin(i*.0131+side*.7+2.2)
     const h=(14+r*r*72*(.35+.65*cluster))*(.4+.6*open)
     slab(glassFine,tint,i,-2,h,z,w,w)
     if(cap<.5)slab(glassFine,tint,i,h,h*1.16,z,w*.55,w*.55)
     if(h>52)box(0xff3063,i,h*(cap<.5?1.16:1)+.5,z,.7,.7,.7,true)
   }
 }
 // South Beach streamline façades with setbacks, balconies and vertical neon blades.
 for(let x=-154,n=0;x<end;n++){
   const w=17+rand()*14,h=9+Math.floor(rand()*4)*3.2,d=13+rand()*7,z=18.4+rand()*4
   const white=[0xffe2c4,0xe89faf,0x9fe5df,0xffcf9a][n%4],neon=[pink,blue,0xff9362,0xf97fea][n%4]
   box(white,x,h*.5,z+d*.5,w,h,d)
   box(white,x,h+.95,z+d*.57,w*.61,1.93,d*.67)
   box(neon,x,h+1.97,z+d*.57,w*.62,.18,d*.68,true)
   box(0x281e3a,x,1.88,z-.09,w-.9,3.8,.4)
   for(let j=0;j<8;j++){
     let X=x+(j/8-.445)*(w-.72)
     box(j%4===0?0xffc793:0x725072,X,1.73,z-.29,w/8-.49,3.25,.04,true)
     box(0xd58a81,X+w/16,1.92,z-.55,.23,3.91,.54)
   }
   box(white,x,3.9,z-1,w+.21,.38,3.45)
   box(neon,x,3.87,z-2.73,w+.24,.15,.13,true)
   for(let y=5.5;y<h-.5;y+=3.2){
     box(0x423e60,x,y,z-.12,w-1.5,1.98,.52)
     for(let k=-3;k<=3;k++){
       let X=x+k*(w-1.5)/7
       box(rand()<.23?0xffbb75:0x754d70,X,y,z-.405,(w-1.5)/7-.25,1.69,.06,true)
     }
     box(white,x,y-1.02,z-.54,w+.4,.26,1.75)
     box(0x352d4e,x,y-.54,z-1.29,w+.32,.1,.1)
   }
   box(white,x,h-.1,z-.35,w+.51,.39,1.02)
   box(neon,x,h+.08,z-.84,w+.59,.13,.18,true)
   const X=x+w*.29
   box(white,X,2.33+h/2,z-1.49,2.05,h,2.63)
   for(let k=-1;k<=1;k++)box(neon,X+k*.54,h/2+2.03,z-2.85,.15,h+.33,.15,true)
   panels.sign(2+n%6,x-w*.09,h+.66,z-1.31,w*.58,2.26,Math.PI)
   x+=w+2.75
 }
}


export {horizon,beach,promenade,signs}
