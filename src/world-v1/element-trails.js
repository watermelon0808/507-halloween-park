import * as THREE from 'three';

const styles={
 fire:{kind:0,length:3.2,width:.185},
 water:{kind:1,length:2.75,width:.15},
 ice:{kind:2,length:2.1,width:.106},
 shadow:{kind:3,length:3.65,width:.24},
};
const vertex=`
 attribute vec3 aHead,aAxis;
 attribute vec4 aStyle;
 uniform float uTime;
 varying vec2 vTrail;
 varying float vKind,vSeed;
 #include <fog_pars_vertex>
 void main(){
  float along=position.y;
  vec3 head=(modelViewMatrix*vec4(aHead,1.)).xyz;
  vec3 axis=normalize(mat3(modelViewMatrix)*aAxis);
  vec4 mvPosition=vec4(head-axis*aStyle.x*along,1.);
  vec3 right=cross(axis,vec3(0.,0.,1.));
  right=length(right)<.004?vec3(1.,0.,0.):normalize(right);
  float arc=aStyle.w==1.?-.21*along*along:.035*sin(along*9.-uTime*12.+aStyle.z)*along;
  mvPosition.y+=arc;
  mvPosition.xyz+=right*position.x*aStyle.y*(.75+.5*along);
  vKind=aStyle.w;vSeed=aStyle.z;vTrail=vec2(position.x,along);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }`;
const fragment=`
 uniform float uTime,uGain;
 varying vec2 vTrail;
 varying float vKind,vSeed;
 #include <fog_pars_fragment>
 void main(){
  float q=vTrail.y,p=vTrail.x;
  float pulse=.58+.42*sin(q*29.+vSeed-uTime*19.+sin(q*11.-uTime*7.));
  float wave=sin(q*20.-uTime*16.+vSeed);
  float line=exp(-pow((p-.22*wave)*3.7,2.));
  float sheath=exp(-p*p*3.0);
  float falloff=(1.-smoothstep(.12,1.,q))*smoothstep(0.,.14,q);
  vec3 rgb;float widthGain;
  if(vKind<.5){
   rgb=vec3(2.2,.16,.012)*sheath+vec3(2.7,.96,.09)*line*pulse;
   widthGain=.57;
  }else if(vKind<1.5){
   float strand=exp(-pow((p+.37*wave)*5.,2.));
   rgb=vec3(.028,.36,.73)*sheath+vec3(.31,1.35,1.85)*(line+strand)*.72;
   widthGain=.54;
  }else if(vKind<2.5){
   rgb=vec3(.10,.48,.86)*sheath+vec3(.65,1.7,2.1)*line*pulse;
   widthGain=.46;
  }else{
   float fin=exp(-pow((p-.50*wave)*4.5,2.));
   rgb=vec3(.22,.025,.53)*sheath+vec3(.89,.10,1.78)*fin*pulse;
   widthGain=.56;
  }
  gl_FragColor=vec4(rgb,falloff*widthGain*uGain*(1.-smoothstep(.62,1.,abs(p))));
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;

export function createElementTrails(){
 const capacity=64,segments=12;
 const geometry=new THREE.InstancedBufferGeometry();
 const vertices=[],indices=[];
 for(let i=0;i<=segments;i++){
  vertices.push(-1,i/segments,0,1,i/segments,0);
  if(i<segments){const j=2*i;indices.push(j,j+1,j+2,j+2,j+1,j+3);}
 }
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 geometry.setIndex(indices);
 const attribute=(name,size)=>{
  const attr=new THREE.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(name,attr);return attr;
 };
 const heads=attribute('aHead',3),axes=attribute('aAxis',3),shapes=attribute('aStyle',4);
 const material=new THREE.ShaderMaterial({name:'element-swept-trails',vertexShader:vertex,fragmentShader:fragment,
  uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:{value:0},uGain:{value:1}},
  fog:true,side:THREE.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,blending:THREE.AdditiveBlending});
 const mesh=new THREE.Mesh(geometry,material);
 mesh.name='element-swept-trails';mesh.frustumCulled=false;mesh.visible=false;geometry.instanceCount=0;
 let count=0;
 return {
  mesh,
  begin(){count=0;},
  add(element,position,direction,travelled,seed,cameraPosition){
   const style=styles[element];
   const length=Math.min(style?.length??0,Math.max(0,travelled-1.65));
   if(length<.06||count>=capacity||cameraPosition?.distanceToSquared(position)<(length+1.25)**2)return;
   heads.setXYZ(count,position.x,position.y,position.z);
   axes.setXYZ(count,direction.x,direction.y,direction.z);
   shapes.setXYZW(count,length,style.width,seed*.17,style.kind);count++;
  },
  finish(time,reducedMotion){
   mesh.visible=count>0;
   if(count)for(const attr of [heads,axes,shapes]){
    attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;
   }
   geometry.instanceCount=count;material.uniforms.uTime.value=time;material.uniforms.uGain.value=reducedMotion?.48:1;
  },
  dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();},
 };
}
