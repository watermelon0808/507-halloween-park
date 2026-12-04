import * as THREE from 'three';

export function createPlayerContactShadow(scene){
 const geometry=new THREE.PlaneGeometry(1.5,1.5);
 geometry.rotateX(-Math.PI/2);
 const shadow=new THREE.ShaderMaterial({
  uniforms:{opacity:{value:0}},transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
  vertexShader:`varying vec2 vGround;void main(){vGround=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float opacity;varying vec2 vGround;
   void main(){
    vec2 p=(vGround-.5)*vec2(2.,2.7);
    float strength=pow(max(0.,1.-dot(p,p)),2.7);
    gl_FragColor=vec4(.012,.015,.023,strength*opacity);
   }`,
 });
 const mesh=new THREE.Mesh(geometry,shadow);
 mesh.name='Grounded visitor contact shadow';mesh.visible=false;scene.add(mesh);
 let fade=0;
 return {
  update(position,show,giant,night,dt){
   fade=THREE.MathUtils.lerp(fade,show?1:0,1-Math.exp(-dt*20));
   mesh.visible=fade>.008;
   if(show){mesh.position.set(position.x,position.y+.037,position.z);mesh.scale.setScalar(giant?2.65:1);}
   shadow.uniforms.opacity.value=fade*THREE.MathUtils.lerp(.40,.56,night);
  },
  dispose(){mesh.removeFromParent();geometry.dispose();shadow.dispose();},
 };
}
