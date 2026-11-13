import { DISTRICTS } from './expansion-rules.js';

// Pure world-space bounds for the same Blender-authored solid structures.
// Shared by walking and server/client broom collision; water and plants excluded.
const bounds = [];
function add(id,x,y,z,w,h,d,frame=null) {
  if(frame){const c=Math.cos(frame.yaw),s=Math.sin(frame.yaw),xx=x*c+z*s,zz=-x*s+z*c,ww=Math.abs(w*c)+Math.abs(d*s),dd=Math.abs(w*s)+Math.abs(d*c);x=frame.x+xx;z=frame.z+zz;y+=frame.y||0;w=ww;d=dd;}
  bounds.push(Object.freeze({id:`authored-world-${id}`,minX:x-w/2,maxX:x+w/2,minY:y,maxY:y+h,minZ:z-d/2,maxZ:z+d/2}));
}
for(const x of[291.5,299])for(const z of[38.7,45.3])add(`harbor-post-${x}-${z}`,x,.29,z,.36,3.91,.36);
for(let i=0;i<32;i++){const a=i/32*Math.PI,b=(i+1)/32*Math.PI,z0=42+Math.cos(a)*3.8,z1=42+Math.cos(b)*3.8,y0=4.2+Math.sin(a)*1.25,y1=4.2+Math.sin(b)*1.25;add(`harbor-roof-${i}`,295,Math.min(y0,y1)-.04,(z0+z1)/2,10,Math.abs(y1-y0)+.08,Math.abs(z1-z0)+.04);}
for(const[x,z]of[[286,38],[285,47],[303,39]])add(`harbor-lamp-${x}`,x,0,z,.48,3.3,.48);
for(let j=0;j<=30;j+=5)add(`causeway-lamp-${j}`,172+j/34*113,0,25+j/34*17+5.5,.48,3.3,.48);
for(const[id,{entrance}]of Object.entries(DISTRICTS)){
 const frame={...entrance,yaw:id==='west'?Math.PI/2:['east','ocean'].includes(id)?-Math.PI/2:0};
 for(const side of[-1,1]){add(`district-gate-${id}-lamp-${side}`,side*7,0,0,.5,3.3,.5,frame);add(`district-gate-${id}-pier-${side}`,side*6,0,0,1.4,7.9,1.4,frame);}
 for(let i=0;i<24;i++){const a=i/24*Math.PI,b=(i+1)/24*Math.PI,x0=Math.cos(a)*6,x1=Math.cos(b)*6,y0=5.67+Math.sin(a)*3.33,y1=5.67+Math.sin(b)*3.33;add(`district-gate-${id}-arch-${i}`,(x0+x1)/2,Math.min(y0,y1)-.34,0,Math.abs(x1-x0)+.68,Math.abs(y1-y0)+.68,.68,frame);}
}
for(const side of[-1,1]){add(`photo-pier-${side}`,side*3*1.15,0,30,.62*1.15,3.1,1.1);add(`photo-plinth-${side}`,side*3.9*1.15,0,30,1.2*1.15,1.15,1.2);}
for(const x of[-25.2,25.2])for(let i=0;i<8;i++)add(`memorial-${x}-${i}`,x+(i%4-1.5)*2.1,0,-43.5+Math.floor(i/4)*3-.9,1.3,1.45,.5);
export const WORLD_DETAIL_COLLIDERS=Object.freeze(bounds);
const lights=[];
function light(id,x,y,z,frame=null){if(frame){const c=Math.cos(frame.yaw),s=Math.sin(frame.yaw),xx=x*c+z*s,zz=-x*s+z*c;x=frame.x+xx;z=frame.z+zz;y+=frame.y||0;}lights.push(Object.freeze({id,position:Object.freeze({x,y,z}),color:'#93c8ba',recommendedCandela:120,range:10}));}
for(const[x,z]of[[286,38],[285,47],[303,39]])light(`detail-harbor-${x}`,x,2.7,z);
for(let j=0;j<=30;j+=5)light(`detail-causeway-${j}`,172+j/34*113,2.7,25+j/34*17+5.5);
for(const[id,{entrance}]of Object.entries(DISTRICTS)){const frame={...entrance,yaw:id==='west'?Math.PI/2:['east','ocean'].includes(id)?-Math.PI/2:0};for(const side of[-1,1])light(`detail-gate-${id}-${side}`,side*7,2.7,0,frame);}
export const WORLD_DETAIL_LIGHTS=Object.freeze(lights);
