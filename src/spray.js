import * as T from 'three'
import {V,rng,add,texture} from './scene-kit.js'
import {track,road} from './physics.js'

const {water,mud}=track
const random=rng(6523)
const clamp=T.MathUtils.clamp
const TAU=Math.PI*2

// Closed-form particle paths let seeking and slow motion reproduce a frame
// without keeping a second mutable simulation running behind the cars.
export function makeSpray(scene,i){
  const z=i?-2.05:2.05
  const count=innerWidth<760?86:152
  const temp=new T.Object3D()
  const particles=Array.from({length:count},(_,j)=>({
    shift:random(),height:random(),reach:random(),speed:.58+random()*.48,
    axle:j%3===0?1:-1,side:j%2?1:-1,size:.018+.064*random()**2
  }))
  const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshPhongMaterial({shininess:62,specular:0xffffff}),count)
  drops.frustumCulled=false
  scene.add(drops)
  for(let j=0;j<count;j++)drops.setColorAt(j,new T.Color().setScalar(.42+.75*random()))
  const fog=texture(128,128,g=>{
    const f=g.createRadialGradient(64,64,0,64,64,64)
    for(const [x,a] of [[0,1],[.1,.83],[.4,.34],[1,0]])f.addColorStop(x,'rgba(255,255,255,'+a+')')
    g.fillStyle=f;g.fillRect(0,0,128,128)
  })
  const halo=new T.Sprite(new T.SpriteMaterial({map:fog,color:0x72e7ff,transparent:true,
    opacity:.62,depthWrite:false,blending:T.AdditiveBlending}))
  halo.scale.set(8,3,1)
  scene.add(halo)
  const shafts=new T.Group()
  scene.add(shafts)
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    blending:T.AdditiveBlending,uniforms:{level:{value:water.level}},
    vertexShader:`
    varying vec3 local;
    varying float worldY;
    void main(){
      local=position;
      worldY=(modelMatrix*vec4(position,1.)).y;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`
    uniform float level;
    varying vec3 local;
    varying float worldY;
    void main(){
      float f=1.-smoothstep(level-.22,level+.03,worldY);
      float a=pow(clamp(1.-local.x/7.7,0.,1.),1.8);
      gl_FragColor=vec4(.26,.87,1.,a*f*.28);
    }`})
  material.forceSinglePass=true
  for(const s of [-1,1]){
    for(const r of [.22,.48,1.1]){
      const cyl=new T.CylinderGeometry(r,.052,7.7,10,1,true)
      cyl.rotateZ(-Math.PI/2);cyl.translate(3.85,0,0)
      add(shafts,cyl,material,2.18,.66,s*.57)
    }
  }
  return (s,t)=>{
    const wet=s.wet>.003,dirty=s.mud>.005
    const speed=Math.abs(s.v)
    shafts.visible=halo.visible=wet&&s.y+.42<water.level
    if(shafts.visible){
      shafts.position.set(s.x,s.y,z);shafts.rotation.z=s.pitch
      halo.position.set(s.x+2.55,s.y+.65+2.55*Math.sin(s.pitch),z)
    }
    drops.visible=(wet||dirty)&&speed>.18
    if(!drops.visible)return
    const mat=drops.material
    mat.specular.set(wet?0xd5eeff:0x735448)
    mat.color.set(wet?0x9fe5ff:0x844120)
    mat.emissive.set(wet?0x35738d:0x200c05)
    const power=clamp(speed/10,.18,1.32)
    let visible=0
    for(const p of particles){
      const f=(t*p.speed*1.76+p.shift)%1
      const lift=4*f*(1-f)*power*(.094+1.23*p.height**2)
      const dx=p.axle*1.26-f*(1.3+speed*.49)*p.reach
      const xx=s.x+dx
      const yy=wet?water.level+.055:road(xx)+.03
      const zz=z+p.side*(.84+f*(.37+1.64*p.reach))
      const scale=p.size*(.45+.84*power)*(1.23-f*.85)
      temp.position.set(xx,yy+lift,zz)
      temp.scale.set(scale*(wet?.58:1.43),scale*(wet?1.67:1.14),scale)
      temp.rotation.set(f*4,p.shift*TAU,wet?(f-.5)*2.5:f*11)
      temp.updateMatrix()
      drops.setMatrixAt(visible++,temp.matrix)
    }
    drops.count=visible;drops.instanceMatrix.needsUpdate=true
  }
}
