// Regrade only the earth at the lower west tread. The surrounding park terrain
// uses large triangles; moving their original vertices would affect distant land.
export function fitWestLanding(T,terrain,landingY){
  const geom=terrain.geometry;
  const xs=[-22.4,-20.05,-18.53,-18.28], zs=[46.72,47.1,50.9,51.28];
  const pos=geom.attributes.position,uv=geom.attributes.uv,col=geom.attributes.color;
  const verts=[],indices=[],tex=[],colors=[];
  const index=Array.from(geom.index.array);
  for(let i=0;i<pos.count;i++){
    verts.push(pos.getX(i),pos.getY(i),pos.getZ(i));tex.push(uv.getX(i),uv.getY(i));colors.push(col.getX(i),col.getY(i),col.getZ(i));
  }
  function vertex(i){return [pos.getX(i),pos.getY(i),pos.getZ(i),uv.getX(i),uv.getY(i),col.getX(i),col.getY(i),col.getZ(i)];}
  function split(poly,axis,limit){
    const lo=[],hi=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],da=a[axis]-limit,db=b[axis]-limit;
      if(da<=0)lo.push(a);if(da>=0)hi.push(a);
      if(da*db<0){
        const t=da/(da-db),point=a.map((v,i)=>v+t*(b[i]-v));
        lo.push(point);hi.push(point);
      }
    }
    return [lo,hi].filter(p=>p.length>=3);
  }
  const edge=(v,a,b,c,d)=>Math.max(0,Math.min(1,(v-a)/(b-a),(d-v)/(d-c)));
  let retessellated=0;
  for(let offset=0;offset<index.length;offset+=3){
    const face=index.slice(offset,offset+3), x=face.map(i=>pos.getX(i)),z=face.map(i=>pos.getZ(i));
    if(Math.max(...x)<=xs[0]||Math.min(...x)>=xs[3]||Math.max(...z)<=zs[0]||Math.min(...z)>=zs[3]){indices.push(...face);continue;}
    retessellated++;
    let patches=[face.map(vertex)];
    for(const [axis,cuts] of [[0,xs],[2,zs]]) for(const cut of cuts){
      patches=patches.flatMap(poly=>poly.some(a=>a[axis]<cut-1e-9)&&poly.some(a=>a[axis]>cut+1e-9)?split(poly,axis,cut):[poly]);
    }
    for(const polygon of patches){
      const start=verts.length/3;
      for(const [vx,vy,vz,u,v,r,g,b] of polygon){
        const weight=edge(vx,...xs)*edge(vz,...zs);
        verts.push(vx,vy+weight*(landingY-vy),vz);tex.push(u,v);colors.push(r,g,b);
      }
      for(let j=1;j<polygon.length-1;j++)indices.push(start,start+j,start+j+1);
    }
  }
  const surface=new T.BufferGeometry();
  for(const [name,data,n] of [['position',verts,3],['uv',tex,2],['color',colors,3]])
    surface.setAttribute(name,new T.Float32BufferAttribute(data,n));
  surface.setIndex(indices);surface.computeVertexNormals();surface.computeBoundingSphere();surface.computeBoundingBox();
  terrain.geometry=surface;geom.dispose();return retessellated;
}
