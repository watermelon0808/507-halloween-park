export const PHOTO_PROP_IDS=new Set(['user-photo-figure','user-photo-sofa']);
const point=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export function validatePhotoProps(world){
 const props=world.photoProps;if(!props)return;
 if(!point(props.center)||!Array.isArray(props.models))throw new Error('合照模型配置缺少有效中心和模型列表');
 const ids=new Set();
 for(const model of props.models){
  if(!PHOTO_PROP_IDS.has(model.id)||ids.has(model.id)||!point(model.position)||!Number.isFinite(model.rotationY)||!Number.isFinite(model.scale)||model.scale<=0)throw new Error('合照模型位置、朝向或比例无效：'+model.id);
  if(world.assets.find(a=>a.id===model.id)?.url!==model.url||typeof model.url!=='string')throw new Error('合照模型地址与场景目录不一致：'+model.id);
  ids.add(model.id);
 }
 if(ids.size!==PHOTO_PROP_IDS.size)throw new Error('合照人物与沙发须成对配置');
}

export function placePhotoProp(root,id,world){
 if(!PHOTO_PROP_IDS.has(id))return false;
 const model=world.photoProps?.models.find(m=>m.id===id);if(!model)throw new Error('合照模型缺少放置配置：'+id);
 root.position.fromArray(model.position);root.rotation.set(0,model.rotationY,0);root.scale.setScalar(model.scale);root.updateMatrixWorld(true);return true;
}

export function nearbyPhotoPropIds(world,position){
 const props=world.photoProps;if(!props)return [];
 const[x,y,z]=props.center;if((position.x-x)**2+(position.y-y)**2+(position.z-z)**2>=75**2)return [];
 return props.models.map(m=>m.id);
}

// This hysteresis belongs only to the two small high-density photo props.
// Regional scenery/landmark draw distance and quality are not changed.
export function syncPhotoPropVisibility(packs,world,position,state){
 const center=world.photoProps?.center,d2=center&&position?(position.x-center[0])**2+(position.y-center[1])**2+(position.z-center[2])**2:Infinity;
 if(d2<75**2)state.near=true;else if(d2>=130**2)state.near=false;
 state.ready=true;for(const id of PHOTO_PROP_IDS)if(!packs.has(id))state.ready=false;
 state.visible=state.ready&&state.near;
 for(const id of PHOTO_PROP_IDS){const pack=packs.get(id);if(pack)pack.scene.visible=state.visible;}
 return state;
}
