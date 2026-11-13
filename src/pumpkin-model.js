import * as THREE from 'three';

// A pinched crown, nine uneven ribs and a bent woody stem replace the round prop.
export function createPumpkinGeometry(){
  const geometry=new THREE.SphereGeometry(.75,32,20),position=geometry.attributes.position;
  const colors=new Float32Array(position.count*3),color=new THREE.Color();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i),a=Math.atan2(z,x),height=y/.75;
    const rib=Math.cos(a*9+.1*Math.sin(a*3));
    const bulge=1+.13*rib*Math.sqrt(Math.max(0,1-height*height));
    const crown=Math.exp(-(x*x+z*z)/.035)*(y>0?.14:-.055);
    position.setXYZ(i,x*bulge,y-crown,z*bulge);
    color.setRGB(.83+rib*.09,.53+rib*.08,.22+rib*.035);
    colors.set([color.r,color.g,color.b],i*3);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
  geometry.name='ribbed-pumpkin-body';return geometry;
}

export function createPumpkinStemGeometry(){
  const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(-.02,-.12,0),new THREE.Vector3(0,.04,0),new THREE.Vector3(.035,.17,.02),new THREE.Vector3(.13,.27,.035)]);
  const geometry=new THREE.TubeGeometry(curve,6,.075,6,false);geometry.name='curved-pumpkin-stem';return geometry;
}
