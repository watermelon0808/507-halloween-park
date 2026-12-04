import * as THREE from'three';
import {LAKE_SHOW_CONTROL}from'./lake-show.js';
// Water jets and projected mist are engine VFX. Their solid nozzle and shore
// switch geometry live in the Blender lake-life-g source.
export function createLakeShowView(scene){
 const root=new THREE.Group();root.name='LAKE_G_SHARED_WATER_SHOW';root.visible=false;scene.add(root);
 const n=4096,positions=new Float32Array(n*3),seeds=new Float32Array(n*4);
 for(let i=0;i<n;i++){const nozzle=i%19,lane=Math.floor(i/19),seed=(Math.imul(i+1,2654435761)>>>0)/4294967296;seeds.set([-44+nozzle*88/18,17+nozzle%5,seed,lane%3],i*4);}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('droplet',new THREE.BufferAttribute(seeds,4));
 const uniforms={time:{value:0},fade:{value:0},screenScale:{value:600}};
 const material=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  vertexShader:`attribute vec4 droplet;uniform float time;uniform float fade;uniform float screenScale;varying float alpha;varying vec3 tint;
   void main(){float life=2.0*droplet.y/9.8;float age=fract(time/life+droplet.z)*life;
    float lift=.84+.31*sin(droplet.x*.08-time*.71)+(1.-abs(droplet.x/49.))*.16;
    float y=(droplet.y*age-4.9*age*age)*lift;
    float x=droplet.x+sin(droplet.x*.11+time*.47)*age*1.15+sin(age*5.0+droplet.z*40.0)*.13;
    float z=-sin(droplet.x/44.0*1.5707963)*4.0+sin(droplet.z*27.0+age*2.0)*.22+(droplet.w-1.)*age*.9;
    vec4 mv=modelViewMatrix*vec4(x,y,z,1.0);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(screenScale*(.15+droplet.z*.11)/max(1.0,-mv.z),1.5,11.0);
    alpha=fade*smoothstep(0.0,.09,age)*(1.0-smoothstep(life-.21,life,age));
    vec3 cool=mix(vec3(.18,.66,1.35),vec3(.53,.17,1.1),.5+.5*cos(droplet.x*.12+time*.43));
    tint=mix(cool,vec3(1.28,.66,.16),smoothstep(.46,.93,sin(droplet.x*.072-time*.28)));}`,
  fragmentShader:`varying float alpha;varying vec3 tint;void main(){float r=length(gl_PointCoord-.5)*2.0;float a=exp(-r*r*5.0)*(1.0-smoothstep(.65,1.0,r))*alpha;gl_FragColor=vec4(tint*1.3,a*.7);#include <colorspace_fragment>
}`.replace('#include','\n#include')});
 const jets=new THREE.Points(geometry,material);jets.frustumCulled=false;root.add(jets);
 const mistUniforms={time:{value:0},fade:{value:0}},mistMaterial=new THREE.ShaderMaterial({uniforms:mistUniforms,transparent:true,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:`uniform float time;uniform float fade;varying vec2 vUv;void main(){vec2 p=vUv-.5;float edge=(1.0-smoothstep(.35,.5,abs(p.x)))*(1.0-smoothstep(.34,.5,abs(p.y)));float drops=.5+.5*sin(vUv.x*180.0+sin(vUv.y*20.0-time*3.0)*2.0);float r=length(p*vec2(1.0,1.15));float ring=exp(-pow((r-.27)*90.0,2.0));float stars=pow(max(0.0,sin(vUv.x*43.0+time*.25)*sin(vUv.y*31.0-time*.6)),22.0);vec3 color=mix(vec3(.08,.15,.4),vec3(.9,.51,.2),ring);float a=(.025*drops+ring*.26+stars*.14)*edge*fade;gl_FragColor=vec4(color*1.25,a);\n#include <colorspace_fragment>
}`});
 const mistGeometry=new THREE.PlaneGeometry(88,24),mist=new THREE.Mesh(mistGeometry,mistMaterial);mist.position.set(0,10,.1);mist.frustumCulled=false;root.add(mist);
 const shimmerGeometry=new THREE.PlaneGeometry(114,44);shimmerGeometry.rotateX(-Math.PI/2);
 const shimmerMaterial=new THREE.ShaderMaterial({uniforms:mistUniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform float time,fade;varying vec2 vUv;
   void main(){
    vec2 p=(vUv-.5)*vec2(5.7,2.2);float x=p.x,z=p.y;
    float r=length(vec2(x*.37,z));
    float wave=pow(max(0.,cos(r*24.-time*2.75+x*.9)),18.);
    float ripple=pow(max(0.,cos(z*27.+sin(x*15.+time*1.3)*1.3-time*2.)),7.);
    float sources=pow(max(0.,cos(x*9.5+sin(time*.47))),4.);
    vec3 color=mix(vec3(.12,.36,1.34),vec3(.65,.18,1.18),.5+.5*sin(x*1.8+time*.43));
    color=mix(color,vec3(1.25,.60,.16),smoothstep(.18,.88,cos(x*1.4-time*.32)));
    float edge=(1.-smoothstep(1.3,2.8,abs(x)))*(1.-smoothstep(.12,1.1,abs(z)));
    float a=edge*(.25*wave+.33*ripple*sources+.07*sources)*fade;
    if(a<.005)discard;gl_FragColor=vec4(color,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 const shimmer=new THREE.Mesh(shimmerGeometry,shimmerMaterial);shimmer.name='Moon lake light choreography';shimmer.position.y=.055;root.add(shimmer);
 let current=null;
 return{
  async prewarm(renderer,camera,scene){const visible=root.visible;root.visible=true;try{await renderer.compileAsync(root,camera,scene);}finally{root.visible=visible;}},
  update(time,state,night,camera){
   current=state;root.visible=!!state&&night&&time>=state.startAt&&time<state.startAt+state.duration&&
    (!camera||Math.hypot(camera.x-state.origin.x,camera.z-state.origin.z)<460);
   if(!root.visible)return;
   const age=time-state.startAt,continuous=state.source==='all-night',fade=continuous?1:Math.min(1,age/2,(state.duration-age)/3);
   root.position.copy(state.origin);uniforms.time.value=mistUniforms.time.value=continuous?time%5400:age;
   uniforms.fade.value=mistUniforms.fade.value=Math.max(0,fade);uniforms.screenScale.value=(globalThis.innerHeight||720)*.85;
  },
  interaction(time,night,position){return night&&Math.hypot(position.x-LAKE_SHOW_CONTROL.x,position.y-LAKE_SHOW_CONTROL.y,position.z-LAKE_SHOW_CONTROL.z)<5?{id:'lake-show:start',name:current?'观赏月幕水庭':'启动月幕水庭',position:LAKE_SHOW_CONTROL,interactionRadius:3,prompt:current?'水幕正在演出':'按 E，抬手启动湖上水幕'}:null;},
  stats:()=>({visible:root.visible,particles:n,show:current?.id??null,waterLights:root.visible}),
  dispose(){root.removeFromParent();geometry.dispose();material.dispose();mistGeometry.dispose();mistMaterial.dispose();shimmerGeometry.dispose();shimmerMaterial.dispose();},
 };
}
