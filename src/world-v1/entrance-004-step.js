import * as T from 'three';

// The simulation and the sole turf cells under the west steps receive the same
// short tapered excavation. No distant terrain vertex or collision is moved.
const xs=[-22.4,-20.05,-18.53,-18.28],zs=[46.72,47.1,50.9,51.28];
const edge=(v,[a,b,c,d])=>Math.max(0,Math.min(1,(v-a)/(b-a),(d-v)/(d-c)));
function divide(poly,axis,k){
  const left=[],right=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],da=a[axis]-k,db=b[axis]-k;
    if(da<=0)left.push(a);if(da>=0)right.push(a);
    if(da*db<0){const t=da/(da-db),v=a.map((x,c)=>x+(b[c]-x)*t);left.push(v);right.push(v);}
  }
  return [left,right].filter(p=>p.length>=3);
}
export function fitLand(root){
  const rect=new T.Box3(new T.Vector3(xs[0],3.7,zs[0]),new T.Vector3(xs[3],4.2,zs[3]));
  root.updateMatrixWorld(true);let changed=0;
  root.traverse(n=>{
    const g=n.geometry;if(!n.isMesh||!g?.index||n.isInstancedMesh)return;
    if(!new T.Box3().setFromObject(n).intersectsBox(rect))return;
    const keys=Object.keys(g.attributes).filter(k=>k!=='position'),p=g.attributes.position;
    const attributes=keys.map(k=>g.getAttribute(k)), idx=g.index,extra=[],indices=[];
    const world=new T.Vector3(),inv=n.matrixWorld.clone().invert();
    const vertex=i=>{
      world.fromBufferAttribute(p,i).applyMatrix4(n.matrixWorld);
      return [...world.toArray(),...attributes.flatMap(a=>Array.from({length:a.itemSize},(_,c)=>a.getComponent(i,c)))];
    };
    for(let i=0;i<idx.count;i+=3){
      const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)],pts=ids.map(vertex);
      if(Math.max(...pts.map(p=>p[0]))<=xs[0]||Math.min(...pts.map(p=>p[0]))>=xs[3]||
        Math.max(...pts.map(p=>p[2]))<=zs[0]||Math.min(...pts.map(p=>p[2]))>=zs[3]){indices.push(...ids);continue;}
      let pieces=[pts];
      for(const [axis,lines] of [[0,xs],[2,zs]])for(const line of lines)
        pieces=pieces.flatMap(poly=>poly.some(v=>v[axis]<line-1e-8)&&poly.some(v=>v[axis]>line+1e-8)?divide(poly,axis,line):[poly]);
      for(const poly of pieces){
        const start=p.count+extra.length;
        for(const v of poly){v[1]+=(3.822-v[1])*edge(v[0],xs)*edge(v[2],zs);world.fromArray(v).applyMatrix4(inv);v.splice(0,3,...world.toArray());extra.push(v);}
        for(let j=1;j<poly.length-1;j++)indices.push(start,start+j,start+j+1);
      }
      changed++;
    }
    if(!extra.length)return;
    const clone=new T.BufferGeometry();let offset=0;
    for(const [key,a] of [['position',p],...keys.map((k,i)=>[k,attributes[i]])]){
      const buffer=new Float32Array((a.count+extra.length)*a.itemSize);
      for(let i=0;i<a.count;i++)for(let c=0;c<a.itemSize;c++)buffer[i*a.itemSize+c]=a.getComponent(i,c);
      for(let i=0;i<extra.length;i++)for(let c=0;c<a.itemSize;c++)buffer[(a.count+i)*a.itemSize+c]=extra[i][offset+c];
      clone.setAttribute(key,new T.BufferAttribute(buffer,a.itemSize));offset+=a.itemSize;
    }
    clone.setIndex(indices);clone.computeBoundingBox();clone.computeBoundingSphere();n.geometry=clone;
  });return changed;
}
