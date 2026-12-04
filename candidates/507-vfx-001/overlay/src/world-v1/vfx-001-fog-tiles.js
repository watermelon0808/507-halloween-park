import { DataTexture, NearestFilter } from 'three';

const columns=32, rows=18;
const edges=[];
for(let corner=0;corner<8;corner++)for(const bit of [1,2,4]){
  if(!(corner&bit))edges.push(corner,corner|bit);
}

// Each bit denotes a volume whose projected support can cover a tile. Expand
// by one field texel so a full-resolution bilateral footprint remains safe.
export class FogTiles {
  constructor(){
    this.bytes=new Uint8Array(columns*rows*4);
    this.texture=new DataTexture(this.bytes,columns,rows);
    this.texture.minFilter=this.texture.magFilter=NearestFilter;
    this.texture.generateMipmaps=false;
    this.texture.needsUpdate=true;
    this.cells=new Uint32Array(this.bytes.buffer);
    this.lastUpload=new Uint32Array(this.cells.length);
    this.corners=new Float64Array(24);
    this.bounds=[0,0,0,0];
  }
  reset(){this.bytes.fill(0);}
  commit(){
    // Wind moves density inside each support. Stationary bounds usually need
    // no GPU upload even while the field itself changes every frame.
    for(let i=0;i<this.cells.length;i++){
      if(this.cells[i]!==this.lastUpload[i]){
        this.lastUpload.set(this.cells);
        this.texture.needsUpdate=true;
        break;
      }
    }
  }
  include(x,y,w){
    const u=.5+.5*x/w,v=.5+.5*y/w,b=this.bounds;
    if(u<b[0])b[0]=u;if(v<b[1])b[1]=v;
    if(u>b[2])b[2]=u;if(v>b[3])b[3]=v;
  }
  add(index,center,radius,direction,matrix,near,fieldWidth,fieldHeight){
    let rx=radius.x,ry=radius.y,rz=radius.z;
    if(radius.w>.5){
      // The beam is rotationally symmetric about the supplied axis. A
      // world-aligned enclosing box keeps oblique and near-plane rays safe.
      const sq=ry*ry,ring=Math.max(rx*rx,rz*rz);
      rx=Math.sqrt(ring+(sq-ring)*direction.x*direction.x);
      ry=Math.sqrt(ring+(sq-ring)*direction.y*direction.y);
      rz=Math.sqrt(ring+(sq-ring)*direction.z*direction.z);
    }
    const e=matrix.elements,p=this.corners,b=this.bounds;
    b[0]=b[1]=Infinity;b[2]=b[3]=-Infinity;
    let inFront=0;
    for(let i=0;i<8;i++){
      const x=center.x+(i&1?rx:-rx),y=center.y+(i&2?ry:-ry),z=center.z+(i&4?rz:-rz);
      const j=3*i;
      p[j]=e[0]*x+e[4]*y+e[8]*z+e[12];
      p[j+1]=e[1]*x+e[5]*y+e[9]*z+e[13];
      p[j+2]=e[3]*x+e[7]*y+e[11]*z+e[15];
      if(p[j+2]>=near){inFront++;this.include(p[j],p[j+1],p[j+2]);}
    }
    if(!inFront)return;
    if(inFront<8){
      for(let i=0;i<edges.length;i+=2){
        const a=edges[i]*3,k=edges[i+1]*3,wa=p[a+2],wb=p[k+2];
        if((wa<near)===(wb<near))continue;
        const t=(near-wa)/(wb-wa);
        this.include(p[a]+t*(p[k]-p[a]),p[a+1]+t*(p[k+1]-p[a+1]),near);
      }
    }
    const x0=Math.max(0,Math.floor((b[0]-1/fieldWidth)*columns));
    const y0=Math.max(0,Math.floor((b[1]-1/fieldHeight)*rows));
    const x1=Math.min(columns-1,Math.floor((b[2]+1/fieldWidth)*columns));
    const y1=Math.min(rows-1,Math.floor((b[3]+1/fieldHeight)*rows));
    const channel=index>>3,bit=1<<(index&7),bytes=this.bytes;
    for(let y=y0;y<=y1;y++){
      for(let x=x0;x<=x1;x++)bytes[(y*columns+x)*4+channel]|=bit;
    }
  }
  dispose(){this.texture.dispose();}
}
