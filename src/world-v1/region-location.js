import {WORLD_V1_DATA as D} from './terrain-data.js';
import {isInDryCityAir} from './terrain-rules.js';
const moon=D.waters.find(w=>w.id==='moon');
export function visitorRegion(position){
 if(position.y< -14&&position.x<0)return'underground';
 if(isInDryCityAir(position)||position.y< -3&&position.x>130)return'ocean';
 if(position.y>72&&position.z< -700)return'sky';
 // The shared lake and its shore activities belong to the common park. A
 // nearest-centre Voronoi split otherwise mislabels both shores as other zones.
 if(((position.x-moon.center.x)/(moon.radii.x+56))**2+((position.z-moon.center.z)/(moon.radii.z+48))**2<=1)return'common';
 let id='common',distance=Infinity;
 for(const z of D.zones){if(['sky','ocean','underground'].includes(z.id))continue;const d=Math.hypot(position.x-z.origin.x,position.z-z.origin.z);if(d<distance){distance=d;id=z.id;}}
 return id;
}
export function recordVisitorProgress(player){
 const id=visitorRegion(player.position);player.visitedRegions??=[];if(!player.visitedRegions.includes(id))player.visitedRegions.push(id);
 const seen=new Set(player.guestGreetings||[]);for(const[id,reward]of[['noface','noface-ticket'],['nyanko','nyanko-guide'],['hagrid','hagrid-care']])if(player.souvenirs?.includes(reward))seen.add(id);
 for(const count of[3,8,15])if(seen.size>=count){player.souvenirs??=[];const badge='guest-journal-'+count;if(!player.souvenirs.includes(badge))player.souvenirs.push(badge);}
}
