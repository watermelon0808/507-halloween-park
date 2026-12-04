import { Reflector } from 'three/addons/objects/Reflector.js';
import walks from './garden-walk-data.js';
import { createAvenue } from './avenue.js';
import { createGardenTea } from './garden-tea.js';
import { createLakeside } from './lakeside.js';
import { plantGardenEdges } from './garden-planting.js';

const LAKE = { x: 0, z: -330, rx: 130, rz: 95, water: 3.2 };
const STONEWORK = '/assets/world-v1/main-park-v5/grounds/carved-setts.glb';
const TAU = Math.PI * 2;

function clamp01(n) { return Math.max(0, Math.min(1, n)); }
function ease(a, b, n) { const t = clamp01((n - a) / (b - a)); return t * t * (3 - 2 * t); }
function basinRadius(x, z) { return Math.hypot(x / LAKE.rx, (z - LAKE.z) / LAKE.rz); }

// Three independent shoreline elevations: water surface, walkable mainland,
// and the higher island stage. The basin forms part of the terrain itself.
export function landHeight(x, z) {
  const r = basinRadius(x, z);
  const noise = .48 * Math.sin(x * .066 + Math.sin(z * .043)) + .31 * Math.cos(z * .091 - x * .023);
  if (r < 1.025) return -1.75 + 5.69 * ease(.83, 1.024, r) +
    noise * .12 * (1 - ease(.95, 1.024, r));
  const boundary = Math.max(Math.abs(x + 48) - 233, -z - 501, z - 93);
  const hills = ease(0, 165, boundary);
  return 3.94 + .012 * noise + hills * (9 + 4.6 * Math.sin(x * .012) +
    2.2 * Math.cos(z * .019) + 5.5 * Math.sin(x * .024 + z * .017));
}

function grainTexture(T, paving) {
  let seed = paving ? 307 : 7341;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const edge = 128, data = new Uint8Array(edge * edge * 4);
  for (let y = 0; y < edge; y++) for (let x = 0; x < edge; x++) {
    const grain = random(), variation = Math.sin(TAU * (2 * x + y) / edge) *
      Math.cos(TAU * (x - 4 * y) / edge);
    const tone = Math.min(253, (paving ? 192 : 181) + grain * (paving ? 47 : 62) +
      variation * 10 + (paving && grain < .045 ? -24 : 0));
    const i = 4 * (y * edge + x);
    data.set([tone, tone, tone, 255], i);
  }
  const tex = new T.DataTexture(data, edge, edge);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

function geometry(T, positions, indices, uvs, colors) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  if (uvs) geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices); geo.computeVertexNormals(); geo.computeBoundingSphere();
  return geo;
}

function buildLandscape(T, root) {
  const pos = [], indices = [], uv = [], color = [];
  const mud = new T.Color('#827c62'), bank = new T.Color('#8c916a'), grass = new T.Color('#698557');
  const dry = new T.Color('#9ba16d'), sample = new T.Color();
  const slices = 152;
  const radii = [.008, .16, .39, .68, .78, .83, .88, .92, .95, .973, .99, 1.007, 1.025];
  for (let r = 1.06; r < 9; r += r < 4 ? .07 : .15) radii.push(r);
  for (let j = 0; j < radii.length; j++) {
    const r = radii[j];
    for (let i = 0; i < slices; i++) {
      const a = TAU * i / slices, x = LAKE.rx * r * Math.cos(a), z = LAKE.z + LAKE.rz * r * Math.sin(a);
      pos.push(x, landHeight(x, z), z); uv.push(x * .41, z * .41);
      const variation = .5 + .23 * Math.sin(.105 * x + .017 * z) * Math.cos(.072 * z) +
        .17 * Math.cos(.045 * z - .055 * x);
      sample.copy(mud).lerp(bank, ease(.9, 1, r)).lerp(grass, ease(1, 1.052, r))
        .lerp(dry, variation * .55 * ease(1, 1.052, r));
      color.push(sample.r, sample.g, sample.b);
      if (j) {
        const b = j * slices + i, c = j * slices + (i + 1) % slices;
        indices.push(b - slices, c, b, b - slices, c - slices, c);
      }
    }
  }
  const map = grainTexture(T, false);
  const terrain = new T.Mesh(geometry(T, pos, indices, uv, color),
    new T.MeshStandardMaterial({ map, roughness: .96, vertexColors: true }));
  terrain.name = 'Moon Lake basin and planted park terrain'; terrain.receiveShadow = true; root.add(terrain);

  // Review 05: a 30 x 26 m waterline and a 24 x 20 m stage shelf, 4 m west
  // of the lake axis. An 11.4 m stage can stand fully on the level crown.
  const rocks = [], rockIdx = [], rockColors = [], rockUv = [];
  const rows = [[6.2,5.2,8],[12,10,8],[12.13,10.15,7.89],[12.44,10.68,7.42],[12.58,10.77,7.33],
    [12.98,11.46,6.07],[13.21,11.65,5.97],[14.22,12.25,4.7],[15,13,3.2],[14.48,12.45,1.7]];
  const tones = ['#838c68','#87966b','#928c6d','#847d68','#ae9f7f','#776f63','#98816b','#7d776b','#858878','#777e6b'];
  const islandSlices = 104;
  rows.forEach(([rx,rz,h], row) => {
    for (let i = 0; i < islandSlices; i++) {
      const a = TAU * i / islandSlices;
      const rib=.34*Math.sin(7*a+.9)+.21*Math.cos(13*a)+.14*Math.sin(29*a+row*.54);
      const amp = row < 2 ? 0 : 1;
      const x = -4 + Math.cos(a) * (rx + amp * rib), z = LAKE.z + Math.sin(a) * (rz + amp * rib);
      rocks.push(x,h+amp*.19*Math.sin(5*a+row*.19),z);
      rockUv.push((a/TAU)*30,h*.55+.14*Math.cos(5*a));
      sample.set(tones[row]).multiplyScalar(.97+.14*Math.cos(5*a)+.12*Math.sin(13*a));
      rockColors.push(sample.r,sample.g,sample.b);
      const j = row*islandSlices+i, b = row*islandSlices+(i+1)%islandSlices;
      if (row) rockIdx.push(j-islandSlices,b,j,j-islandSlices,b-islandSlices,b);
      if (row === 0 && i > 0 && i < islandSlices-1) rockIdx.push(0,i+1,i);
    }
  });
  const island = new T.Mesh(geometry(T,rocks,rockIdx,rockUv,rockColors),
    new T.MeshStandardMaterial({map, vertexColors:true, roughness:.87}));
  island.name = 'Moon theatre island, weathered shore ledges'; island.receiveShadow = true; root.add(island);
  // Wind- and water-worn blocks collect around the exposed rock shelves.
  // Preserve the view through the stage above the walkable shelf.
  const rock=new T.IcosahedronGeometry(1,1),verts=rock.getAttribute('position');
  for(let i=0;i<verts.count;i++){
    const x=verts.getX(i),y=verts.getY(i),z=verts.getZ(i);
    const scatter=1+.13*Math.sin(7*x+3*y+2*z)+.085*Math.cos(6*z-3*x);
    verts.setXYZ(i,x*scatter,y*scatter,z*scatter);
  }
  rock.computeVertexNormals();
  const abutments=new T.InstancedMesh(rock,new T.MeshStandardMaterial({color:'#958977',roughness:.88}),93);
  const dummy=new T.Object3D(); let seed=82;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<93;i++){
    const a=TAU*i/93+rand()*.13,stratum=i%5===0?1:0;
    const width=.32+rand()*(stratum?.58:1.04);
    const rx=stratum?13.4:14.95,rz=stratum?11.75:12.88;
    dummy.position.set(-4+(rx+(rand()-.45)*.67)*Math.cos(a),stratum?5.04+rand()*.6:3.12+rand()*.72,
      LAKE.z+(rz+(rand()-.45)*.6)*Math.sin(a));
    dummy.rotation.set(rand()*.48,rand()*TAU,rand()*.32);
    dummy.scale.set(width*1.45,width*.67,width);dummy.updateMatrix();
    abutments.setMatrixAt(i,dummy.matrix);sample.set('#ffffff').multiplyScalar(.69+rand()*.43);abutments.setColorAt(i,sample);
  }
  abutments.name='Moon island | split and water-worn footing stones';abutments.receiveShadow=true;root.add(abutments);
}

// Triangulate once, with holes, rather than overlapping the amber border and
// path. This keeps every T-junction and the edge of the main street coplanar.
function polygonSurface(T, regions, height, color, map, name) {
  const pos = [], uv = [], indices = [];
  for (const patch of regions) {
    const loops = patch.map(loop => loop.map(([x,z]) => new T.Vector2(x,z)));
    const tris = T.ShapeUtils.triangulateShape(loops[0],loops.slice(1));
    const base=pos.length/3;
    for (const loop of loops) for (const p of loop) { pos.push(p.x,height,p.y); uv.push(p.x*.65,p.y*.65); }
    for (const [a,b,c] of tris) indices.push(base+a,base+c,base+b);
  }
  const mesh = new T.Mesh(geometry(T,pos,indices,uv),
    new T.MeshStandardMaterial({color,map,roughness:.84}));
  mesh.name = name; mesh.receiveShadow = true; return mesh;
}

function createWater(T, root, registerUpdate) {
  const shader = {
    ...Reflector.ReflectorShader, name:'Moon Lake wave reflection',
    uniforms: {...Reflector.ReflectorShader.uniforms, time:{value:0}, night:{value:0}, liveReflection:{value:0}},
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 projected;
      varying vec3 worldPos;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){
        projected = textureMatrix * vec4(position,1.);
        worldPos = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float time,night,liveReflection;
      varying vec4 projected;
      varying vec3 worldPos;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p=worldPos.xz;
        float waves=sin(dot(p,vec2(.75,.24))+time*1.2)+.48*sin(dot(p,vec2(-.4,1.4))-time*.94);
        float detail=1.-smoothstep(.16,1.,max(fwidth(p.x),fwidth(p.y)));
        vec2 slope=vec2(waves,.72*sin(dot(p,vec2(.21,.83))+time*.83));
        slope+=detail*.23*vec2(sin(dot(p,vec2(1.3,3.7))+time*2.),cos(dot(p,vec2(3.1,-2.6))-time*1.1));
        vec3 eye=normalize(cameraPosition-worldPos);
        float fresnel=pow(1.-clamp(dot(eye,normalize(vec3(-.042*slope.x,1.,-.042*slope.y))),0.,1.),2.0);
        vec2 uv=projected.xy/projected.w + vec2(.002,.003)*slope;
        vec3 horizon=mix(vec3(.43,.57,.66),vec3(.076,.129,.208),night);
        vec3 zenith=mix(vec3(.12,.29,.49),vec3(.018,.036,.076),night);
        vec3 reflection=mix(horizon,zenith,clamp(eye.y,0.,1.));
        if(liveReflection>.001) reflection=mix(reflection,
          texture2D(tDiffuse,clamp(uv,.001,.999)).rgb,liveReflection);
        float rim=smoothstep(.84,1.,length((p-vec2(0.,-330.))/vec2(130.,95.)));
        vec3 deep=mix(vec3(.018,.095,.11),vec3(.009,.041,.066),night);
        vec3 shoal=mix(vec3(.095,.245,.207),vec3(.028,.085,.099),night);
        vec3 water=mix(deep,shoal,rim);
        float glints=pow(max(0.,.5+.32*waves),13.)*.07*detail*(1.-night*.70);
        float amount=mix(.17+.54*fresnel,.20+.65*fresnel,night);
        gl_FragColor = vec4(mix(water,reflection,amount)+vec3(.86,.91,.92)*glints,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  };
  const shape = new T.CircleGeometry(1,160);
  shape.scale(LAKE.rx,LAKE.rz,1);
  const lake = new Reflector(shape,{textureWidth:512,textureHeight:320,multisample:0,clipBias:.001,shader});
  lake.position.set(LAKE.x,LAKE.water,LAKE.z); lake.rotation.x = -Math.PI/2;
  lake.name='Moon Lake, shoreline and Ferris reflection'; root.add(lake);
  const updateReflection=lake.onBeforeRender, uniforms=lake.material.uniforms;
  let last=-Infinity, now=0;
  const previousEye=new T.Vector3(Infinity,Infinity,Infinity);
  lake.userData.reflectionPasses=0;
  lake.onBeforeRender=function(renderer,scene,camera,...rest){
    const eye=camera.position, height=Math.abs(eye.y-LAKE.water);
    if(camera.isOrthographicCamera || height>=80){
      uniforms.liveReflection.value=0;last=-Infinity;return;
    }
    const x=Math.abs(eye.x-LAKE.x),z=Math.abs(eye.z-LAKE.z);
    let dx=0,dz=0;
    if((x/LAKE.rx)**2+(z/LAKE.rz)**2>1){
      // Find the closest point on the ellipse, including diagonal approaches.
      const a=LAKE.rx**2,b=LAKE.rz**2;
      let t=0;
      for(let i=0;i<7;i++){
        const p=a*x*x/((a+t)**2),q=b*z*z/((b+t)**2);
        t+=(p+q-1)/(2*(p/(a+t)+q/(b+t)));
      }
      dx=x-a*x/(a+t); dz=z-b*z/(b+t);
    }
    const distance=Math.hypot(dx,height,dz);
    uniforms.liveReflection.value=1-ease(60,80,distance);
    if(distance>=80){last=-Infinity;return;}
    if(now-last<.12 && previousEye.distanceToSquared(eye)<9)return;
    last=now;previousEye.copy(eye);lake.userData.reflectionPasses++;
    updateReflection.call(this,renderer,scene,camera,...rest);
  };
  registerUpdate((seconds,isNight)=>{
    now=seconds;
    if(uniforms.night.value!==Number(isNight))last=-Infinity;
    uniforms.time.value=seconds; uniforms.night.value=Number(isNight);
  });
}

export async function createGrounds(ctx){
  const {THREE:T,scene,registerUpdate}=ctx;
  const root=new T.Group(); root.name='V5 | Landscaped park and lake'; scene.add(root);
  buildLandscape(T,root); createWater(T,root,registerUpdate);
  const grit=grainTexture(T,true);
  root.add(polygonSurface(T,walks.stone,4.064,'#b0a18a',grit,'Garden walks | compacted mineral aggregate'),
    polygonSurface(T,walks.curb,4.064,'#c5ae86',grit,'Garden walks | inset quarried edging'));
  plantGardenEdges(ctx,root,landHeight);
  createAvenue(ctx);
  createGardenTea(ctx);
  await createLakeside(ctx);
  const carving=await ctx.load(STONEWORK);
  for (const [x,z,rotation] of [[-36.3,-7.45,.23],[68.5,-152,-.33]]){
    const setting=carving.clone(true); setting.position.set(x,4.018,z); setting.rotation.y=rotation;
    setting.name='Carved stonework | garden rest inlet'; root.add(setting);
  }
  return root;
}
