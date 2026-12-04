import { Reflector } from 'three/addons/objects/Reflector.js';

export function prepareAtelierInterior({THREE:T,scene,registerUpdate},fittings) {
  const panels=[], glass=[], mirrors=[];
  const area=new T.Group();
  area.name='月影换装室 · 镜前照明';
  scene.add(area);
  let mainCamera,depth=0;
  const beforeScene=scene.onBeforeRender,afterScene=scene.onAfterRender;
  scene.onBeforeRender=function(renderer,world,camera,...args){
    if(depth++===0)mainCamera=camera;
    beforeScene.call(this,renderer,world,camera,...args);
  };
  scene.onAfterRender=function(...args){
    try{afterScene.apply(this,args);}finally{depth--;}
  };
  fittings.traverse(node=>{
    if(node.userData.atelierMirror)panels.push(node.userData.atelierMirror);
    if(!node.isMesh)return;
    for(const mat of Array.isArray(node.material)?node.material:[node.material]){
      if(mat.name.includes('opal ceiling diffuser')&&!glass.includes(mat))glass.push(mat);
      if(mat.name==='silverMirror'){
        mat.color.set(0xbcbab1);mat.metalness=.77;mat.roughness=.26;mat.envMapIntensity=.8;
      }
    }
  });
  const practicals=[[27.4,6.22,43.14],[28.65,6.22,48.86]].map(position=>{
    const lamp=new T.SpotLight(0xffdec3,0,6.4,1.09,.76,2);
    lamp.position.fromArray(position);
    lamp.target.position.set(position[0]+.14,4.47,position[2]+(position[2]>46?-.34:.34));
    area.add(lamp,lamp.target);return lamp;
  });
  let phase,frame=0,panelBudget=1,insideReflection=false;
  registerUpdate((time,isNight)=>{
    frame=time;panelBudget=1;
    if(phase===isNight)return;
    phase=isNight;
    for(const lamp of practicals)lamp.intensity=isNight?8.0:3.2;
    for(const mat of glass)mat.emissiveIntensity=isNight?.39:.12;
  });
  for(const data of panels){
    const mirror=new Reflector(new T.PlaneGeometry(...data.size),{
      color:0xb9bdc2,textureWidth:768,textureHeight:480,multisample:0,clipBias:.001,
    });
    mirror.name='Atelier silvered fitting mirror';
    const normal=new T.Vector3().fromArray(data.normal);
    mirror.position.fromArray(data.center).addScaledVector(normal,.003);
    mirror.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),normal);
    mirror.material.colorWrite=false;mirror.material.depthWrite=false;
    area.add(mirror);mirrors.push(mirror);
    const reflect=mirror.onBeforeRender, lastEye=new T.Vector3(Infinity,0,0),toEye=new T.Vector3();
    const lastRotation=new T.Quaternion();
    let updated=-Infinity,lastPhase;
    mirror.onBeforeRender=function(renderer,world,camera,...rest){
      toEye.subVectors(camera.position,this.position);
      const eligible=!insideReflection&&camera===mainCamera&&!camera.isOrthographicCamera&&
        toEye.lengthSq()<15*15&&toEye.dot(normal)>.002;
      mirror.material.colorWrite=mirror.material.depthWrite=eligible&&lastPhase===phase;
      if(!eligible)return;
      const changed=lastPhase!==phase||camera.position.distanceToSquared(lastEye)>.0025||
        camera.quaternion.angleTo(lastRotation)>.012;
      if(!changed||panelBudget===0||frame-updated<.12)return;
      insideReflection=true;panelBudget=0;updated=frame;lastPhase=phase;
      lastEye.copy(camera.position);lastRotation.copy(camera.quaternion);
      const visibility=mirrors.map(panel=>panel.visible);
      try {
        for(const panel of mirrors)panel.visible=false;
        reflect.call(this,renderer,world,camera,...rest);
        mirror.material.colorWrite=mirror.material.depthWrite=true;
      } finally {
        mirrors.forEach((panel,i)=>{panel.visible=visibility[i];});
        insideReflection=false;
      }
    };
  }
  return area;
}
