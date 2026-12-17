import * as T from 'three'
import {V,add,rng} from './scene-kit.js'
import {reflectionGLSL} from './reflection.js'

// Periodic wave heights with finite-difference slopes. Store both in a
// mipmapped map so wavelets on the horizon do not shimmer on small screens.
function ripples(){
  const n=256,random=rng(4951),heights=new Float32Array(n*n)
  const d=new Uint8Array(n*n*4)
  for(const [cells,amp] of [[4,.32],[8,.29],[16,.193],[32,.117],[64,.052],[128,.024]]){
    const h=Float32Array.from({length:cells*cells},random)
    const at=(x,y)=>h[(y%cells)*cells+x%cells]
    const ease=f=>f*f*(3-2*f)
    for(let i=0;i<n*n;i++){
      const u=(i%n)*cells/n,v=Math.floor(i/n)*cells/n
      const x=Math.floor(u),y=Math.floor(v),a=ease(u-x),b=ease(v-y)
      heights[i]+=amp*((at(x,y)*(1-a)+at(x+1,y)*a)*(1-b)+(at(x,y+1)*(1-a)+at(x+1,y+1)*a)*b)
    }
  }
  const pack=s=>Math.min(255,Math.max(0,128+s*2270))
  const at=(x,y)=>heights[((y+n)%n)*n+(x+n)%n]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let j=4*(y*n+x)
    d[j]=pack(at(x+1,y)-at(x-1,y))
    d[j+1]=pack(at(x,y+1)-at(x,y-1))
    d[j+2]=255*at(x,y);d[j+3]=255
  }
  const tex=new T.DataTexture(d,n,n)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true
  return tex
}

const surface=`
uniform float time;
uniform vec3 ride[2],sun;
uniform vec2 motion[2];
uniform vec3 crossing;
uniform sampler2D breakers;
varying vec3 wp;
varying float spray;
varying float wave;
`
const vertexShader=surface+`
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  vec2 p=wp.xz;
  float t=time;
  wave=sin(p.x*1.52+p.y*2.15+t*2.75)*.022+sin(p.x*3.1-p.y*1.18+t*1.95)*.015;
  wave+=sin(p.y*4.85+p.x*.72-t*2.43)*.012;
  spray=0.;
  #ifdef FORD
    for(int k=0;k<2;k++){
      vec2 s=p-ride[k].xz;
      float speed=motion[k].x;
      float activeWave=motion[k].y*min(1.,speed*.18);
      float bow=length((s-vec2(1.43,0.))*vec2(.88,1.1));
      float side=abs(s.y)-1.04+min(s.x-1.6,0.)*.293;
      float ridge=exp(-abs(side)*3.)*smoothstep(-15.,-.2,s.x)*(1.-smoothstep(.59,1.5,s.x));
      float nose=exp(-abs(bow-1.13)*3.)*smoothstep(-.4,1.75,s.x);
      float crest=activeWave*(ridge+nose);
      wave+=crest*.215;
      wave+=activeWave*.063*sin(12.*side-t*7.)*exp(-abs(side))*smoothstep(-16.,.2,s.x)*(1.-smoothstep(.65,1.52,s.x));
      spray+=crest;
    }
  #endif
  wp.y+=wave;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const fragmentShader=surface+reflectionGLSL+`
void main(){
  vec3 dir=normalize(wp-cameraPosition);
  float distanceToEye=length(wp-cameraPosition);
  vec2 p=wp.xz;
  float t=time;
  vec3 lo=texture2D(breakers,p*vec2(.078,.167)+t*vec2(.027,.049)).rgb-.5;
  vec3 hi=texture2D(breakers,p.yx*vec2(.295,.148)+t*vec2(-.063,.033)).grb-.5;
  vec3 smallWave=texture2D(breakers,p*vec2(.42,.88)+lo.xy*.042-t*vec2(.027,.092)).rgb-.5;
  vec2 rough=(lo.xy*.52+hi.xy*.29+smallWave.xy*.177);
  vec3 basis=normalize(cross(dFdx(wp),dFdy(wp)));
  basis*=sign(basis.y);
  vec3 normal=normalize(basis+vec3(rough.x,.0,rough.y)*(.43+spray*.65));
  float fres=pow(max(0.,1.-abs(dot(normal,dir))),3.);
  vec3 beam=reflect(dir,normal);
  float facing=max(0.,dot(beam,sun));
  float scatter=pow(facing,42.);
  float glitter=pow(facing,1280.);
  float caustic=clamp(.49+wave*3.+lo.b*.93+hi.b*.73,0.,1.);
  vec3 depth=mix(vec3(.002,.021,.081),vec3(.006,.17,.22),caustic);
  vec3 sky=mix(vec3(.032,.077,.19),vec3(.014,.019,.099),smoothstep(.02,.7,beam.y));
  sky+=vec3(.09,.27,.39)*scatter;
  vec3 color=mix(depth,sky,.42+.45*fres);
  float alpha=1.;
  #ifdef FORD
    float edge=min(p.x-crossing.x,crossing.y-p.x);
    float shore=1.-smoothstep(.1,2.4,edge+(hi.b+lo.b)*2.);
    vec2 wobble=(rough*.068+normal.xz*.015+vec2(.0,wave*.32))*min(1.,9./distanceToEye);
    vec4 reflected=mirrorAt(wp,wobble);
    color=mix(color,reflected.rgb,.86*reflected.a*(.59+.41*fres));
    vec3 cyan=vec3(.27,.79,1.);
    float foam=smoothstep(.18,.67,spray*.82+.39*shore+4.4*wave*.24+lo.b*.58+smallWave.b*.72+hi.b*.49);
    for(int k=0;k<2;k++){
      vec2 s=p-ride[k].xz;
      float wake=motion[k].y*smoothstep(-10.,-1.,s.x)*(1.-smoothstep(-1.,1.4,s.x));
      float trail=exp(-abs(abs(s.y)+s.x*.15-1.)*2.8);
      foam+=wake*trail*smoothstep(.0,.27,smallWave.b+lo.b+hi.b);
      float light=smoothstep(1.7,2.22,s.x)*exp(-abs(abs(s.y)-.58)*1.6-.398*abs(s.x-2.22));
      color+=cyan*light*1.12*motion[k].y;
      color+=vec3(.99,.034,.047)*exp(-abs(abs(s.y)-.7)*2.1-abs(s.x+2.25)*1.75)*motion[k].y;
    }
    foam=clamp(foam,0.,1.);
    alpha=clamp(.48+.43*fres+.53*foam-.21*shore,.22,.975);
    color=mix(color,vec3(.47,.86,1.)*(.92+smallWave.b),foam*.95);
    if(cameraPosition.y<crossing.z){
      color=mix(vec3(.072,.32,.49),vec3(.36,.85,1.),caustic+foam*.36);
      alpha=.54+foam*.37;
    }
  #else
    float columns=texture2D(breakers,vec2(p.x*.006+rough.x*.017,.41)).b;
    vec3 neon=mix(vec3(.52,.066,.49),vec3(.065,.48,.96),smoothstep(.38,.57,columns));
    color+=neon*smoothstep(.38,.68,columns)*smoothstep(.15,.64,caustic)*(.082+fres*.21);
    color=mix(color,vec3(.029,.032,.141),smoothstep(68.,281.,distanceToEye));
  #endif
  color+=vec3(.57,.84,1.)*(.28*scatter+2.6*glitter);
  gl_FragColor=vec4(color,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function tide(scene,vars,{start,end,level}){
  Object.assign(vars,{crossing:{value:V(start,end,level)},breakers:{value:ripples()},
    motion:{value:[new T.Vector2(),new T.Vector2()]}})
  function surfaceMesh(parent,ford,w,d,x,y,z){
    const material=new T.ShaderMaterial({uniforms:vars,vertexShader,fragmentShader,
      defines:ford?{FORD:1}:{},side:T.DoubleSide,transparent:ford,depthWrite:!ford})
    material.forceSinglePass=true
    const compact=Math.min(innerWidth,innerHeight)<680
    const g=new T.PlaneGeometry(w,d,ford?Math.ceil(w*(compact?3:5)):96,ford?(compact?30:54):22)
    g.rotateX(-Math.PI*.5)
    const mesh=add(parent,g,material,x,y,z)
    mesh.renderOrder=ford?4:45
    return mesh
  }
  const ford=surfaceMesh(scene,true,end-start,10.96,(start+end)/2,level,0)
  const sea=surfaceMesh(scene,false,3100,480,820,-1.7,-245.4)
  return {ford,sea}
}
