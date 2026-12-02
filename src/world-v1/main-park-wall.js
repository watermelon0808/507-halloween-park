import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// The park wall is surveyed stone: its GLB is authored in game metres, so the
// scene places it at the origin and relies on the collider record from
// assets/world-v1/main-park-wall/layout.json for everything the player touches.
export async function loadMainParkWall(scene,wall,stage){
 const gltf=await new GLTFLoader().loadAsync(wall.url);
 const root=gltf.scene;
 root.name='main-park-wall';
 root.traverse(node=>{
  if(!node.isMesh)return;
  node.castShadow=true;
  node.receiveShadow=true;
 });
 await stage?.compileAsync?.(root,stage.camera,scene);
 scene.add(root);
 return root;
}
