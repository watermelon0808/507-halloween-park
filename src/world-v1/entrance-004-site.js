// Coordinates are taken from the R1 portal, barrel, drum and roof sections
// in 507-ART-001/model/build_gate.py. Split curved envelopes so a rounded
// tower base does not create a square wall across the adjacent approach.
export function gateR1Colliders() {
  const colliders=[];
  const box=(name,minX,maxX,minY,maxY,minZ,maxZ)=>colliders.push({
    id:'507-004:gate:'+name,gameBounds:{minX,maxX,minY,maxY,minZ,maxZ}
  });
  const opening=7, spring=7.31;
  for(const side of [-1,1]) {
    const span=(key,inner,outer,lo,hi,z0,z1)=>box(key+side,
      side<0?-outer:inner,side<0?-inner:outer,lo,hi,z0,z1);
    span('jamb',opening,17.65,4.064,spring,21.83,29.53);
    for(let i=0;i<16;i++) {
      const lo=spring+opening*Math.sin(i*Math.PI/32);
      const hi=spring+opening*Math.sin((i+1)*Math.PI/32);
      const inner=opening*Math.cos(i*Math.PI/32);
      span('arch-'+i+'-',inner,17.65,lo,hi,21.83,29.53);
    }
    span('shoulder',0,17.65,spring+opening,15.18,22.15,29.21);
    span('parapet',5.89,17.65,15.18,17.33,22.15,29.21);
    for(let i=0;i<20;i++) {
      const lo=15.18+.40*i,hi=lo+.40;
      const d=Math.min(Math.abs(lo-18.60),Math.abs(hi-18.60));
      span('oculus-'+i+'-',lo<18.6&&hi>18.6?2.70:Math.sqrt(Math.max(0,2.70**2-d**2)),
        5.89,lo,hi,22.15,29.21);
    }
    const drum=(label,r,lo,hi)=>{
      const half=10,cx=side*17.70;
      for(let i=-half;i<half;i++){
        const front=i*r/half,back=(i+1)*r/half;
        const extent=Math.sqrt(r*r-((front+back)*.5)**2);
        box(label+side+'-'+i,cx-extent,cx+extent,lo,hi,25.52+front,25.52+back);
      }
    };
    drum('foot',6.52,4.064,5.32);drum('tower',6.34,5.32,20.72);
    const roof=[[20.72,6.52],[22.5,5.8],[24.34,4.37],[26.22,2.57],[27.56,1.12],[28.54,.20]];
    for(let i=0;i<roof.length-1;i++)drum('slate'+i+'-',(roof[i][1]+roof[i+1][1])/2,roof[i][0],roof[i+1][0]);
  }
  return colliders;
}

// The regular game uses metre coordinates. The reviewed garden and the A court
// share Z49, four metres south of the construction-version planter.
export function adjustEntranceLayout(layout) {
  const shifted=structuredClone(layout);
  const doorstep = shifted.walkSurfaces.find(surface => surface.id === 'v5:entrance:wardrobe public floor');
  if (!doorstep) throw Error('未找到东侧换装室门口地板');
  doorstep.entranceCourt = '507-004';
  const walls=shifted.colliders.filter(item=>item.id.startsWith('v5:entrance:stone planter segment-'));
  const imp=shifted.nightColliders.find(item=>item.id==='v5:entrance:pumpkin imp body');
  if(walls.length!==14 || !imp)throw Error('可玩版原花坛物理记录不匹配');
  for(const wall of [...walls,imp]){wall.gameBounds.minZ+=4;wall.gameBounds.maxZ+=4;}
  shifted.lightMarkers=shifted.lightMarkers.filter(marker=>!marker.id.startsWith('storefront-'));
  for(const marker of shifted.lightMarkers) {
    if(marker.id.startsWith('street-string-')) marker.position[2]+=64;
    if(marker.id.startsWith('gate-vault-')) marker.position[2]=25.68+(marker.position[2]-17.4)*.55;
    if(marker.id.startsWith('gate-facade-')) marker.position=[Math.sign(marker.position[0])*11.5,9.3,30.25];
    if(marker.id==='gate-eclipse-wash') marker.position=[0,19.15,30.30];
    if(marker.id.startsWith('wardrobe-front-')) Object.assign(marker,{candela:24,range:7.6});
    if(marker.id.startsWith('wardrobe-interior-')) Object.assign(marker,{candela:25,dayCandela:14});
  }
  const lantern=shifted.lightMarkers.find(item=>item.id==='planter-jack-o-lantern');
  if(lantern)lantern.position[2]+=4;
  for(const [x,z,halfX,halfZ,top] of [[-7.8,51.5,.88,.53,4.47],[7.8,51.5,.88,.53,4.47],
      [21.4,42.22,.22,.62,4.34],[21.4,49.68,.22,.62,4.34]]){
    (shifted.dayColliders??=[]).push({id:'show:flower-box-'+x+'-'+z,
      gameBounds:{minX:x-halfX,maxX:x+halfX,minY:4.0,maxY:top,minZ:z-halfZ,maxZ:z+halfZ}});
  }
  return shifted;
}

export function retireEntranceAssets(data) {
  const retired=new Set(['wardrobe-wayfinding','entrance-paving']);
  for(const catalog of [data,data.world])catalog.assets=catalog.assets.filter(a=>!retired.has(a.id));
  if (Array.isArray(data.world.mainParkAssets)) data.world.mainParkAssets = data.world.mainParkAssets.filter(id => !retired.has(id));
  // The mask-making exhibit and its furniture belonged inside the removed west building.
  // Its archived room stays available to full-world and construction builds.
  const west='entrance-costume-atelier';
  const world=data.world;
  if (world.indoorDestinations) world.indoorDestinations=world.indoorDestinations.filter(d=>d.id!=='room-g:'+west);
  if (world.indoorResidents) world.indoorResidents=world.indoorResidents.filter(d=>d.roomId!==west);
  if (world.indoorGamesG?.rooms) world.indoorGamesG.rooms=world.indoorGamesG.rooms.filter(d=>d.id!==west);
  const legacyArt=world['interiors-g-common'];
  if (legacyArt) {
    for (const key of ['sharedNodes','dayNodes','nightNodes','templateOnly']) {
      if (Array.isArray(legacyArt[key])) legacyArt[key]=legacyArt[key].filter(name=>typeof name!=='string'||!name.includes(west));
    }
    if (legacyArt.rooms) legacyArt.rooms=legacyArt.rooms.filter(d=>d.id!==west);
    if (legacyArt.animations) legacyArt.animations=legacyArt.animations.filter(anim=>!anim.node?.includes(west));
  }
  const guide=data.npcs.find(n=>n.id==='park-arrival-host');
  if(guide)guide.brief='面向城门，广场右边是月影换装室。进拱门靠近裁缝，按 E 试穿。绕过花坛穿过城门就到主街。';
}

const courtSurfaces = new WeakMap();
export function gameCourtSurface(position, surface, walkSurfaces) {
  const {x,y,z} = position;
  if(surface?.layer!=='ground' || y<=2.7 || x < -22.4 || x > 20 || z < 34 || z > 80) return surface;
  if (!courtSurfaces.has(walkSurfaces)) {
    courtSurfaces.set(walkSurfaces,walkSurfaces.some(s => s.entranceCourt === '507-004'));
  }
  if (!courtSurfaces.get(walkSurfaces)) return surface;
  const height = entranceSurface(x,z,surface.height);
  return height===surface.height ? surface : {...surface,height,layer:'authored',id:'507-004:granite-court'};
}
export function entranceSurface(x,z,original) {
  const edge=(v,a,b,c,d)=>Math.max(0,Math.min(1,(v-a)/(b-a),(d-v)/(d-c)));
  if(x>=-22.4&&x<=-18.28&&z>=46.72&&z<=51.28){
    const w=edge(x,-22.4,-20.05,-18.53,-18.28)*edge(z,46.72,47.1,50.9,51.28);
    original+=(3.822-original)*w;
  }
  if(z>=47.1&&z<=50.9&&x>=-20&&x<=-18.55){
    if(x < -19.52)return 3.824;
    if(x < -19.03)return 3.944;
    return 4.064;
  }
  if(x>=-20&&x<=20&&z>=34&&z<=64&&Math.hypot(x,z-49)>=5.90)return 4.064;
  if(Math.abs(x)<=6&&z>64&&z<=80)return 4.064;
  return original;
}
