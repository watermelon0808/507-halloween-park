import * as THREE from 'three';

function normalizeMarkers(markers){
  return markers.flatMap(marker=>{
    if(marker.kind&&marker.kind!=='point')return[];
    const position=Array.isArray(marker.position)?marker.position:[marker.position?.x,marker.position?.y,marker.position?.z];
    if(!position.every(Number.isFinite))return[];
    const color=Array.isArray(marker.color)?marker.color:new THREE.Color(marker.color||'#ffd0a0').toArray();
    return[{...marker,position,color,recommendedCandela:marker.recommendedCandela??marker.intensity??90}];
  });
}

// A fixed light pool avoids recompiling a material for a different number of
// lamps every time the player walks past a new authored fixture.
export function createProductionLighting({scene,markers=[]}){
  const root=new THREE.Group();root.name='production-practical-lighting';scene.add(root);
  let fixtures=normalizeMarkers(markers);
  const pool=Array.from({length:8},()=>{const light=new THREE.PointLight('#ffd0a0',0,19,2);light.castShadow=false;root.add(light);return light;});
  let lastSelect=-Infinity,selected=[];
  return {setMarkers(markers){fixtures=normalizeMarkers(markers);lastSelect=-Infinity;},update(time,night,camera,enabled=true){
    root.visible=enabled;if(!enabled)return;
    if(time-lastSelect>.35||time<lastSelect){
      selected=fixtures.map(m=>({m,d:(m.position[0]-camera.position.x)**2+(m.position[1]-camera.position.y)**2+(m.position[2]-camera.position.z)**2}))
        .sort((a,b)=>a.d-b.d).slice(0,pool.length).map(item=>item.m);lastSelect=time;
    }
    pool.forEach((light,i)=>{
      const marker=selected[i];if(!marker){light.intensity=0;return;}
      light.position.fromArray(marker.position);light.color.fromArray(marker.color||[1,.55,.22]);
      const interior=marker.interior===true||String(marker.id||'').endsWith('-interior');
      light.distance=marker.range??(interior?32:19);
      light.intensity=(marker.recommendedCandela||90)*(interior?.55+.15*night:.025+.375*night);
    });
  },dispose(){root.removeFromParent();pool.forEach(light=>light.dispose());}};
}
