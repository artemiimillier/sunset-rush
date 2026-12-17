import * as T from 'three'
import {V} from './scene-kit.js'

// One oblique reflection pass shared by level asphalt, the flood and the bay.
// The camera projection includes the mobile framing shift. Only things above
// the current plane are admitted into the texture.
export const reflectionGLSL=`
uniform mat4 reflectedVP;
uniform sampler2D reflectedMap;
uniform vec2 mirror;
vec4 mirrorAt(vec3 p,vec2 warp){
  vec4 q=reflectedVP*vec4(p.x,mirror.x,p.z,1.);
  vec2 uv=.5+.5*q.xy/max(.001,q.w)+warp;
  vec2 edge=smoothstep(vec2(0.),vec2(.055),min(uv,1.-uv));
  float valid=mirror.y*edge.x*edge.y*step(.01,q.w);
  return vec4(texture2D(reflectedMap,uv).rgb,valid);
}
`
export function reflection(scene,renderer,vars){
  const cam=new T.PerspectiveCamera(),clip=new T.Plane(),v=new T.Vector4(),q=new T.Vector4()
  const direction=V(),up=V(),normal=V(0,1,0),vp=new T.Matrix4(),mirror=new T.Vector2()
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true,stencilBuffer:false,
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
  Object.assign(vars,{reflectedVP:{value:vp},reflectedMap:{value:target.texture},mirror:{value:mirror}})
  let lastTime=-1e6
  const last=V(1e6,0,0),lastQ=new T.Quaternion()
  function render(camera,level,hidden,sky,t){
    const small=renderer.domElement.clientWidth<760||renderer.getPixelRatio()<.85
    const width=renderer.domElement.width,height=renderer.domElement.height
    const scale=Math.min(.72,(small?450:950)/Math.max(width,height))
    target.setSize(Math.max(8,Math.round(width*scale)),Math.max(8,Math.round(height*scale)))
    if(camera.position.y<level+.12||!renderer.shadowMap.enabled){mirror.y=0;return}
    if(mirror.y&&mirror.x===level&&t>=lastTime&&t-lastTime<(small?.05:.022)&&
       last.distanceToSquared(camera.position)<.045&&lastQ.angleTo(camera.quaternion)<.003)return
    lastTime=t;last.copy(camera.position);lastQ.copy(camera.quaternion)
    mirror.set(level,1)
    camera.updateMatrixWorld()
    cam.position.copy(camera.position)
    cam.position.y=2*level-camera.position.y
    camera.getWorldDirection(direction).reflect(normal)
    cam.up.copy(up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal))
    cam.lookAt(direction.add(cam.position));cam.updateMatrixWorld()
    cam.near=camera.near;cam.far=camera.far
    cam.projectionMatrix.copy(camera.projectionMatrix)
    clip.set(normal,-level-.008).applyMatrix4(cam.matrixWorldInverse)
    v.set(clip.normal.x,clip.normal.y,clip.normal.z,clip.constant)
    const p=cam.projectionMatrix.elements
    q.set((Math.sign(v.x)+p[8])/p[0],(Math.sign(v.y)+p[9])/p[5],-1,(1+p[10])/p[14])
    v.multiplyScalar(2/v.dot(q))
    p[2]=v.x;p[6]=v.y;p[10]=v.z+1;p[14]=v.w
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    const prev=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate
    const restore=hidden.filter(m=>m.visible)
    restore.forEach(m=>{m.visible=false})
    sky.position.copy(cam.position)
    renderer.shadowMap.autoUpdate=false
    renderer.setRenderTarget(target)
    try{
      renderer.clear()
      renderer.render(scene,cam)
    }finally{
      renderer.setRenderTarget(prev)
      renderer.shadowMap.autoUpdate=shadows
      sky.position.copy(camera.position)
      restore.forEach(m=>{m.visible=true})
    }
  }
  return render
}
