// Installed scenery is already in world coordinates. Keep moving/controller
// pivots live, but do not recompose thousands of unchanged Blender transforms
// on every simulation, shadow and reflected-camera traversal.
export function freezeAuthoredMatrices(root,{excludedNodes=new Set()}={}){
 root.updateWorldMatrix(true,true);let frozenNodes=0,dynamicNodes=0;
 function visit(node,moving=false){
  const d=node.userData??{},dynamic=moving||excludedNodes.has(node.name)||node.isBone||node.isSkinnedMesh||node.morphTargetInfluences||d.runtime_no_batch||d.runtime_dynamic||d.lifeBellPivot||d.lifeContactPivot||Object.hasOwn(node,'onBeforeRender')||Object.hasOwn(node,'onAfterRender');
  if(dynamic)dynamicNodes++;
  else{node.matrixAutoUpdate=false;node.matrixWorldAutoUpdate=false;frozenNodes++;}
  for(const child of node.children)visit(child,dynamic);
 }
 visit(root);return{frozenNodes,dynamicNodes};
}
