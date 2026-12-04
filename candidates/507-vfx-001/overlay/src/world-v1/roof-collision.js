// The Blender sources author these roofs without movement colliders:
// tools/world-v1-build-five-spacious-shops-h2.py, tools/world-v1-build-lived-in-park.py.
// Emit narrow surface bands only; leave doorways, floors and the open tea terrace clear.
export function completeRoofColliders(world) {
  const rows=[];
  for(const room of world.indoorGamesG?.rooms??[]){
    const id=room.id, [x,north,y]=room.centerNative, yaw=room.yawNative;
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const point=(u,v,h)=>({x:x+u*cos-v*sin,y:y+h,z:-north-u*sin-v*cos});
    function plate(u0,u1,v0,v1,height,thickness,gableBase){
      const corners=[[u0,v0],[u1,v0],[u0,v1],[u1,v1]].map(([u,v])=>point(u,v,height(u,v)));
      const bounds={};
      for(const [k,letter] of [['x','X'],['y','Y'],['z','Z']]){
        bounds['min'+letter]=Math.min(...corners.map(p=>p[k]));
        bounds['max'+letter]=Math.max(...corners.map(p=>p[k]));
      }
      bounds.minY=gableBase===undefined?bounds.minY-thickness:y+gableBase;
      bounds.maxY+=.012;
      rows.push({id:'vfx-roof:'+id+':'+rows.length,gameBounds:bounds});
    }
    if(id==='service-common-festival-bakery'){
      // Site-local 9 脳 4.8 m fabric with a crown in both directions and a 2 m north offset.
      const height=(u,v)=>4.2+.9*Math.sin((u/9+.5)*Math.PI)+.35*Math.sin(((v-2)/4.8+.5)*Math.PI);
      for(let u=0;u<16;u++)for(let v=0;v<8;v++){
        plate(-4.5+9*u/16,-4.5+9*(u+1)/16,-.4+4.8*v/8,-.4+4.8*(v+1)/8,height,.035);
      }
      continue;
    }
    const pharmacy=id==='main-street-apothecary';
    if(!pharmacy && id!=='main-street-tailor')continue;
    const eave=room.levels*3.6+.28;
    const profile=pharmacy?[[0,2.42],[.1,2.37],[2.5,1.40],[8.1,0]]:[[0,2.07],[5.4,2.07],[6.6,1.4],[7.9,0]];
    for(const side of [-1,1])for(let k=1;k<profile.length;k++){
      const [u0,h0]=profile[k-1],[u1,h1]=profile[k];
      const steps=h0===h1?1:Math.ceil((u1-u0)/.24);
      const height=u=>eave+h0+(h1-h0)*(Math.abs(u)-u0)/(u1-u0);
      for(let j=0;j<steps;j++){
        const u=side*(u0+(u1-u0)*j/steps),next=side*(u0+(u1-u0)*(j+1)/steps);
        plate(u,next,-7.1,7.1,height,.12);
        // The real end faces close the roof space above the eaves.
        if(Math.max(h0,h1)>.02)for(const end of [-7,7])plate(u,next,end-.06,end+.06,height,0,eave);
      }
    }
  }
  if(world.park?.wardrobe?.bounds){
    // Main-park construction entrance master, wardrobe(): a closed four-sided
    // mansard from 5.72 to 6.60 metres above the entrance plaza.
    const base=4.064, outer=[21.77,34.22,39.82,52.18], inner=[23.10,32.91,41,51];
    const slab=(x0,x1,z0,z1,y0,y1)=>rows.push({
      id:'vfx-roof:wardrobe:'+rows.length,gameBounds:{minX:x0,maxX:x1,minZ:z0,maxZ:z1,minY:y0,maxY:y1}
    });
    // Nested rings follow the hipped sides and expose the correct underside.
    slab(...outer,base+5.72-.06,base+5.72);
    for(let i=0;i<7;i++){
      const t=i/7, box=outer.map((v,k)=>v+(inner[k]-v)*t);
      slab(...box,base+5.72+.88*t,base+5.72+.88*(i+1)/7);
    }
  }
  return rows;
}
