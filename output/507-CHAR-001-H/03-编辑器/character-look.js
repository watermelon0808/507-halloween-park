import {Color,Vector3} from 'three';
import {controls,costumes,eyes,hair,normalizeProfile,skin} from './character-profile.js';

const paint=new Color();
const phenotypeCache=new WeakMap();
function category(name){
  if(/hair/i.test(name))return 'hair';
  if(/^eyes|eye globe/i.test(name))return 'eyes';
  if(/body|skin/i.test(name))return 'skin';
  if(/cloth|shirt|suit/i.test(name)&&!/shoe/i.test(name))return 'outfit';
  return null;
}

function addCheekColor(material,geometry){
  geometry.computeBoundingBox();
  const cheek=geometry.boundingBox.max.y-.173;
  const strength={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.charCheek=strength;
    shader.uniforms.charCheekHeight={value:cheek};
    shader.vertexShader='varying vec3 charRestPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncharRestPoint=position;');
    shader.fragmentShader='varying vec3 charRestPoint;\nuniform float charCheek, charCheekHeight;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 restDelta=vec2((abs(charRestPoint.x)-.051)/.024,(charRestPoint.y-charCheekHeight)/.025);
      float warmth=(1.0-smoothstep(.25,1.0,length(restDelta)))*smoothstep(.016,.061,charRestPoint.z);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,.81,.85),warmth*.75*charCheek);
    `);
  };
  material.customProgramCacheKey=()=> 'char001-soft-cheek';
  return strength;
}

export function prepareLook(root){
  if(phenotypeCache.has(root))return phenotypeCache.get(root);
  const morphs=new Map(),materials=[],animatedNodes=[];
  root.traverse(node=>{
    if(!node.isMesh)return;
    for(const [name,index] of Object.entries(node.morphTargetDictionary??{})){
      if(!morphs.has(name))morphs.set(name,[]);
      morphs.get(name).push({weights:node.morphTargetInfluences,index});
    }
    const group=category(node.name);
    if(group){
      const isArray=Array.isArray(node.material);
      const next=[].concat(node.material).map(old=>{
        const material=old.clone();
        const cheek=group==='skin'?addCheekColor(material,node.geometry):null;
        materials.push({group,material,base:material.color.clone(),cheek});
        return material;
      });
      node.material=isArray?next:next[0];
    }
    if(node.isSkinnedMesh)animatedNodes.push(node);
  });
  const palette={skin,hair,eyes,outfit:costumes};
  function morph(name,value){for(const link of morphs.get(name)??[])link.weights[link.index]=value;}
  let currentPalette='';
  function apply(value){
    const profile=normalizeProfile(value);
    for(const {id,positive,negative} of controls){
      const value=profile.shape[id]??0;
      if(positive)morph(positive,Math.max(0,value));
      if(negative)morph(negative,Math.max(0,-value));
    }
    const colors={skin:profile.tone,hair:profile.hair,eyes:profile.eyes,outfit:profile.outfit};
    const signature=Object.values(colors).join('|')+'|'+profile.makeup+'|'+profile.style;
    if(signature!==currentPalette){
      currentPalette=signature;
      for(const {group,material,base,cheek} of materials){
        paint.setHex(palette[group][colors[group]].color);
        if(group==='eyes')paint.lerp(new Color(0xffffff),.65);
        if(group==='outfit')paint.lerp(new Color(0xffffff),.60).multiplyScalar(profile.style==='evening'?.72:1);
        material.color.copy(base).multiply(paint);
        if(cheek)cheek.value=profile.makeup;
      }
    }
    root.userData.char001Profile=profile;
    return profile;
  }
  const state={apply,morph,hasMorph:name=>morphs.has(name),morphs:[...morphs.keys()],animatedNodes,
    dispose(){for(const {material} of materials)material.dispose();phenotypeCache.delete(root);}};
  phenotypeCache.set(root,state);
  return state;
}

export function palmCenter(root,name,out=new Vector3()){
  const hand=root.getObjectByName(name==='left'?'hand_l':'hand_r');
  const finger=root.getObjectByName(name==='left'?'middle_01_l':'middle_01_r');
  if(!hand||!finger)return null;
  return hand.getWorldPosition(out).lerp(finger.getWorldPosition(new Vector3()),.54);
}
