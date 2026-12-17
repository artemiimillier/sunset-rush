import * as T from 'three'
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), C=c=>new T.Color(c),TAU=Math.PI*2
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
function texture(w,h,paint,raw=false){
  const c=document.createElement('canvas');c.width=w;c.height=h
  paint(c.getContext('2d'),w,h)
  const map=new T.CanvasTexture(c)
  if(!raw)map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=8
  return map
}
function geometry(p,idx,uv,col){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  if(col)g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.setIndex(idx);g.computeVertexNormals()
  return g
}
function add(parent,g,m,x=0,y=0,z=0){
  const o=new T.Mesh(g,m)
  o.position.set(x,y,z);parent.add(o);return o
}
const vertexShader=`
varying vec3 wp;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const common=`
varying vec3 wp;
uniform vec3 sun;
uniform float time;
uniform sampler2D grains;
float n(vec2 p){return texture2D(grains,p/256.).r;}
float soft(vec2 p){
  vec2 i=floor(p); vec2 f=fract(p);
  return n(i+f*f*(3.-2.*f)+.5);
}
`

export {V,C,TAU,rng,texture,geometry,add,vertexShader,common}
