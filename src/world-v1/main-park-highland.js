import {Group,Vector3} from 'three';
import {attachExpandedRideArt} from '../expanded-ride-art.js';
import {addFestivalRides} from '../festival-rides.js';
import {FESTIVAL_RIDES} from '../festival-rules.js';

export function createMainParkHighland({scene,renderer,loader,lights=[],access}) {
  const root=new Group();
  root.name='MainParkHighland';
  root.position.y=4.064;
  const ids=Object.keys(FESTIVAL_RIDES);
  const animated=[];
  const noOp=()=>{};
  // Keep the original mechanical pivots and paths. All visible surfaces
  // come from the authored geometry pack.
  function pivot(x,y,z,parent=root){
    const node=new Group();
    node.position.set(x,y,z);
    parent.add(node);
    return node;
  }
  const hooks=addFestivalRides({root,mat:noOp,materials:{},glow:noOp,
    box:(_w,_h,_d,_m,x,y,z,parent)=>pivot(x,y,z,parent),
    cylinder:(_rt,_rb,_h,_m,x,y,z,parent)=>pivot(x,y,z,parent),
    sphere:(_r,_m,x,y,z,parent)=>pivot(x,y,z,parent),
    ring:noOp,beam:noOp,platform:noOp,sign:noOp,collider:noOp,attraction:noOp,
    animated,V:(x,y,z)=>new Vector3(x,y,z),
  });
  let art,accessRoot,disposed=false;
  const localLights=[];
  const farFrame=new Map();
  function releaseAccess(node){
    const materials=new Set(),geometries=new Set(),textures=new Set();
    node?.traverse(child=>{
      if(!child.isMesh)return;
      geometries.add(child.geometry);
      for(const material of [child.material].flat())materials.add(material);
    });
    for(const material of materials){for(const value of Object.values(material))if(value?.isTexture)textures.add(value);material.dispose();}
    for(const geometry of geometries)geometry.dispose();
    for(const texture of textures)texture.dispose();
    node?.removeFromParent();
  }
  return {root,
    async load(asset){
      const results=await Promise.allSettled([loader.loadAsync(asset.url),access?loader.loadAsync(access.url):null]);
      if(disposed||results.some(result=>result.status==='rejected')){
        for(const result of results)if(result.status==='fulfilled')releaseAccess(result.value?.scene);
        const failure=results.find(result=>result.status==='rejected');
        if(failure)throw failure.reason;
        return;
      }
      art=attachExpandedRideArt({root,hooks,asset:results[0].value,renderer,ids});
      accessRoot=results[1].value?.scene;
      if(accessRoot){
        // Blender authored the platforms at survey elevations; root already raises the machines.
        accessRoot.position.y-=root.position.y;
        accessRoot.traverse(node=>{if(node.isMesh){node.castShadow=false;node.receiveShadow=true;}});
        root.add(accessRoot);
        for(const marker of access.lightMarkers??[]){
          const light={position:new Vector3(...marker.position),intensity:marker.candela,day:0,range:marker.range,color:marker.color,mode:'night'};
          localLights.push(light);lights.push(light);
        }
      }
      scene.add(root);
    },
    update({time,nightBlend,camera,reducedMotion}){
      if(!art||!camera)return;
      for(const ride of animated){
        const {position,duration}=FESTIVAL_RIDES[ride.id];
        if(Math.hypot(camera.position.x-position.x,camera.position.z-position.z)>205){
          const step=Math.floor(time*8);
          if(farFrame.get(ride.id)===step)continue;
          farFrame.set(ride.id,step);
        }
        const phase=((time%(duration+5))+(duration+5))%(duration+5);
        ride.update(reducedMotion?0:Math.min(1,phase/duration));
      }
      art.update(time,nightBlend);
    },
    dispose(){
      disposed=true;
      for(const light of localLights){const index=lights.indexOf(light);if(index>=0)lights.splice(index,1);}
      art?.dispose();releaseAccess(accessRoot);root.removeFromParent();
    },
  };
}
