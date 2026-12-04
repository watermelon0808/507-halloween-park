import {streetTrees} from './playable-street-planting.js';
import {avenueTreeSites} from './avenue-tree-sites.js';

// Preserve the approved entrance specimens. The two avenue crowns share a Fab GLB.
export const treeSpecies = [
  {id:'tree_small_02',label:'细冠观赏树',height:4.62},
  {id:'jacaranda_tree',label:'蓝花楹',height:6.15},
  {id:'island_tree_02',label:'海岛阔叶树',height:4.25},
  {id:'fab_wide_crown',label:'宽冠庭园树',height:6.4,file:'fab-avenue-trees'},
  {id:'fab_upright_crown',label:'直冠庭园树',height:6.8,file:'fab-avenue-trees'},
];
const sites = [
  [0,-22.7,54,-.34,1],[1,-21.2,36.6,.82,1],
  [2,21.0,67,2.15,.93],[2,21.5,35.5,.12,1.05],
  ...streetTrees
];
const avenueSites=Object.values(avenueTreeSites).flatMap(zone=>zone.map(([id,x,z,elevation])=>[
  3+(Math.abs(x+z+id)%2),x,z,((id*1.754+Math.abs(x)*.032)%(Math.PI*2)),
  [.84,.96,1.04,.91,1.13][(id+Math.abs(x))%5],elevation,
]));
const pool=new WeakMap();
function buildCache(ctx) {
  if(pool.has(ctx))return pool.get(ctx);
  const value={models:new Map(),clock:{value:0},sunlit:{value:1},depth:new WeakMap()};
  pool.set(ctx,value);
  return value;
}
function bend(shader,cache) {
  shader.uniforms.gardenTime=cache.clock;
  shader.vertexShader='uniform float gardenTime;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vec3 worldRoot = modelMatrix[3].xyz;
    float rootPhase=dot(worldRoot.xz,vec2(.31,.15));
    float branchFlex=smoothstep(.45,4.8,position.y);
    float breeze=sin(gardenTime*1.08+rootPhase+position.y*.58)
        + .31*sin(gardenTime*2.0+position.x*1.89+position.z*1.22);
    transformed.x+=.032*branchFlex*breeze;
    transformed.z+=.014*branchFlex*sin(gardenTime*.92+rootPhase+position.x);
  `);
}
function finishLeaf(T,mat,cache){
  mat.transparent=false;
  mat.alphaTest=.36;
  mat.alphaToCoverage=true;
  mat.onBeforeCompile=s=>{
    bend(s,cache);s.uniforms.gardenSun=cache.sunlit;
    s.fragmentShader='uniform float gardenSun;\n'+s.fragmentShader;
    s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float backLight=pow(max(0.0,-dot(normal,directionalLights[0].direction)),1.3);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.72,.93,.45)
         * directionalLights[0].color * (.12*backLight*gardenSun);
      #endif
    `);
  };
  mat.customProgramCacheKey=()=>'003-leaf-wind-wrap-v1';
  const shadow=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,alphaTest:.36,map:mat.map,side:T.DoubleSide});
  shadow.onBeforeCompile=s=>bend(s,cache);shadow.customProgramCacheKey=()=>'003-leaf-wind-depth-v1';
  cache.depth.set(mat,shadow);
}
async function template(ctx,index) {
  const cache=buildCache(ctx),{id,file=id}=treeSpecies[index];
  if(!cache.models.has(file)){
    cache.models.set(file,(async()=>{
      const gltf=await ctx.load('/assets/world-v1/entrance-004/trees/'+file+'.glb');
      const source=gltf.scene || gltf;
      const materials=new Set();
      source.traverse(n=>{if(n.isMesh)for(const m of [].concat(n.material))materials.add(m);});
      for(const m of materials){
        for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)t.anisotropy=4;
        if(m.userData.tissue==='foliage')finishLeaf(ctx.THREE,m,cache);
        else {
          m.side=ctx.THREE.FrontSide;
          if(file==='fab-avenue-trees')m.color.setRGB(.63,.48,.35);
        }
      }
      return source;
    })());
  }
  const source=await cache.models.get(file);
  const species=file===id?source:source.children.find(node=>node.userData.species===id);
  const layers={};
  species?.traverse(node=>{if(node.userData.tier)layers[node.userData.tier]=node;});
  if(!layers.near||!layers.far)throw Error('树木缺少 LOD '+id);
  return layers;
}
export async function makeTreeSpecimen(ctx,index,{lod='near'}={}){
  const layers=await template(ctx,index),root=layers[lod].clone(true);
  const cache=buildCache(ctx);
  root.traverse(n=>{if(!n.isMesh)return;n.receiveShadow=true;n.castShadow=true;
    if(cache.depth.has(n.material))n.customDepthMaterial=cache.depth.get(n.material);
  });
  return root;
}
export async function plantTrees(ctx){
  const T=ctx.THREE, group=new T.Group(),cache=buildCache(ctx),items=[];
  group.name='003 · 庭园乔木';
  await Promise.all([...sites,...avenueSites].map(async([index,x,z,yaw,scale,elevation])=>{
    const tree=new T.Group(), [near,far]=await Promise.all(['near','far'].map(lod=>makeTreeSpecimen(ctx,index,{lod})));
    tree.name=treeSpecies[index].id;tree.scale.setScalar(scale);tree.rotation.y=yaw;
    tree.position.set(x,(ctx.groundY?.(x,z) ?? elevation ?? 3.94)-.025,z);
    tree.add(near,far);group.add(tree);far.visible=false;items.push({tree,near,far,isNear:true,shadow:null});
  }));
  function update(seconds,isNight){
    cache.clock.value=seconds;cache.sunlit.value=isNight?.12:1;
    for(const item of items){
      const d=ctx.camera.position.distanceTo(item.tree.position);
      if(item.isNear?d>28:d<23)item.isNear=!item.isNear;
      item.near.visible=item.isNear;item.far.visible=!item.isNear;
      item.tree.visible=d<152;
      const cast=d<35;
      if(item.shadow!==cast){item.tree.traverse(n=>{if(n.isMesh)n.castShadow=cast;});item.shadow=cast;}
    }
  }
  ctx.registerUpdate(update);update(0,false);return group;
}
