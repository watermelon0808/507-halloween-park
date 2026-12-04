import {getGroundSurface, getWaterFootprint} from './terrain-rules.js';

// Pocket gardens sit between shop end walls. Keep the 11 m promenade, the
// side landings, and both attraction crosswalks clear at walking height.
export const streetTrees = [
  [0,-17.4,-29,.85,.91],[2,18.2,-37,1.85,.87],
  [1,-17.1,-65.5,-.64,.89],[0,17.5,-90.4,1.23,.92],
  [2,-18.8,-115.2,.46,.91],[1,19.4,-115.7,1.69,.82],
];
export const urnRows=[-7.9,-12.1,-26.9,-31.1,-64.9,-88.1,-121.9,-126.1,-140.9,-145.1,-159.9,-164.1,-178.9,-183.1,-197.9,-202.1];
// Dry shoulders of the four west ride paths, the landward edge of the wheel
// forecourt, and the two 3.2 m exhibit walks. Keep each bed out of the lane.
export const rideBeds=[
  ['carousel',-12.5,11.7],['pirate',-49.2,-1.7],['drop',-120,-60],
  ['coaster',-83.1,-95.5],['ferris',111.5,-427],
  ['south-west',-48,-118.8],['south-east',19,-119.7],['south-jets',57,-119.7],
  ['north-west',-54,-171.9],['north-east',65,-171.9],['north-center',11,-171.7],
];

// Open pockets beside the active avenue rather than the central path or shop lots.
// Small, overlapping colonies leave natural gaps between areas of short grass.
const meadowPockets = [
  [-22, -16, 2.0], [-34, -23, 3.4], [-31, -40, 4.9],
  [-27, -57, 4.8], [-33, -78, 5.4], [-24, -96, 3.3],
  [-35, -106, 4.2], [-26, -123, 3.6],
  [24, -17, 3.4], [39, -22, 4.8], [48, -32, 5.6],
  [31, -45, 3.8], [46, -54, 5.0], [32, -66, 4.4],
  [49, -76, 5.0], [34, -92, 4.2], [50, -101, 4.5],
  [29, -116, 3.0], [50, -126, 3.3], [63, -117, 4.8],
];

export function plantAvenueMeadows(add, rand, lawnTop) {
  for (const [index,[cx,cz,spread]] of meadowPockets.entries()) {
    const zone = 'avenue-fab-meadow-' + index;
    for (let colony=0;colony<4;colony++) {
      const angle = rand()*Math.PI*2, radius=spread*(.30+.50*rand());
      const px=cx+Math.cos(angle)*radius, pz=cz+Math.sin(angle)*radius;
      for (let i=0;i<7;i++) {
        const direction=rand()*Math.PI*2, offset=1.18*Math.sqrt(rand());
        const x=px+Math.cos(direction)*offset, z=pz+Math.sin(direction)*offset;
        const terrain=getGroundSurface({x,y:9,z},{layer:'ground'});
        if (terrain?.id!=='ground' || terrain.normal.y<.92 || getWaterFootprint(x,z)) continue;
        const y=lawnTop(x,z,terrain.height);
        if (y!==null) add('meadow',zone,'both',x,y+.008,z,.15+.32*rand());
      }
    }
  }
}

// Use matching dense/sparse authored specimens for near/far clumps. Each is
// normalized around its rooting point before sharing instance transforms.
export async function loadStreetGrass(ctx) {
  const T=ctx.THREE, source=await ctx.load('/assets/world-v1/street-004/grass.glb');
  source.updateMatrixWorld(true);
  const forms=[];
  source.traverse(node=>{
    if(!node.isMesh)return;
    const geo=node.geometry.clone().applyMatrix4(node.matrixWorld);
    geo.computeBoundingBox();
    const b=geo.boundingBox,mid=b.getCenter(new T.Vector3()),s=1/(b.max.y-b.min.y);
    geo.translate(-mid.x,-b.min.y,-mid.z).scale(s,s,s);
    const mat=node.material;
    mat.transparent=false;mat.alphaTest=.46;mat.side=T.DoubleSide;mat.depthWrite=true;mat.roughness=1;
    forms.push(new T.Mesh(geo,mat));
  });
  if(forms.length!==9)throw Error('Fab 草簇应有 9 个独立形态');
  return [[forms[2],forms[0]],[forms[4],forms[6]],[forms[3],forms[7]]];
}

export function plantStreetBorders(add,rand,groundY) {
  for(const side of [-1,1]){
    // Authored limestone urns have 1.44 m rims and a top height of 5.16 m.
    for(const z of urnRows){
      const x=12.6*side,zone=z<-100?'avenue-lake-urns':z<-40?'avenue-shop-urns':'avenue-gate-urns';
      add('shrub',zone,'both',x,5.163,z,.80+.15*rand());
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4+.24*rand(),r=.30+.12*rand();
        add('gazania',zone,'both',x+Math.cos(a)*r,5.163,z+Math.sin(a)*r,1+.22*rand(),side<0?'#ecb65c':'#ece2ce');
      }
    }
    for(const [index,z0] of [-28,-65.4,-90.4,-115.8].entries()){
      const x0=side*(16.8+index*.52),zone='avenue-meadow-'+index;
      for(let island=0;island<5;island++){
        const t=(island-2)/2, cx=x0+.38*side*Math.sin(island),cz=z0+2.4*t;
        for(let i=0;i<7;i++){
          const a=rand()*Math.PI*2,r=.86*Math.sqrt(rand());
          const x=cx+r*Math.cos(a),z=cz+.67*r*Math.sin(a);
          add('meadow',zone,'both',x,groundY(x,z)+.004,z,.21+.19*rand());
        }
      }
    }
  }
  for(const [name,cx,cz] of rideBeds){
    for(let clump=0;clump<3;clump++){
      const bx=cx+(clump-1)*.66,bz=cz+(rand()-.5)*.42;
      for(let i=0;i<6;i++){
        const angle=rand()*Math.PI*2,radius=.36*Math.sqrt(rand());
        const x=bx+Math.cos(angle)*radius,z=bz+Math.sin(angle)*radius;
        add('meadow','ride-shoulder-'+name,'both',x,groundY(x,z)+.006,z,.23+rand()*.16);
      }
    }
  }
}

