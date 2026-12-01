import * as T from 'three';

// S14 is anchored to the island and plays on its own clock. Nothing follows the camera.
export function createLakeFestival({night,registerUpdate}) {
  const root = new T.Group();
  root.name='月幕剧场 · 湖上夜场';night.add(root);
  const clock={value:0};
  function particles(name,arrays,shader,blending=T.AdditiveBlending){
    const geom=new T.BufferGeometry();
    for(const [attr,[size,data]] of Object.entries(arrays)){
      geom.setAttribute(attr,new T.Float32BufferAttribute(data,size));
    }
    const mat=new T.ShaderMaterial({uniforms:{clock},transparent:true,depthWrite:false,
      blending,vertexShader:shader,fragmentShader:`
        varying vec3 shade;varying float alpha;
        void main(){float r=length(gl_PointCoord*2.-1.);
          float a=alpha*(1.-smoothstep(.06,1.,r));if(a<.015)discard;
          gl_FragColor=vec4(shade,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    const obj=new T.Points(geom,mat);obj.name=name;obj.frustumCulled=false;root.add(obj);
  }
  const position=[],motion=[],params=[],colors=[],pal=[0xffb85f,0xcbacff,0xffcf96,0x95dbe5,0xef9c77];
  const marks=[[-69,74,-377],[-33,91,-410],[10,71,-404],[47,96,-416],[16,64,-366],
    [-34,107,-382],[32,82,-396],[-6,115,-432]];
  for(let k=0;k<marks.length;k++){
    const spokes=128;
    for(let i=0;i<spokes;i++){
      const y=1-2*(i+.5)/spokes,theta=(i+.5)*2.399963+k*.7,r=Math.sqrt(1-y*y);
      const speed=10.5+2.1*Math.sin(i*16.14+k)+(k%3)*1.2;
      for(let t=0;t<6;t++){
        position.push(...marks[k]);motion.push(r*Math.cos(theta)*speed,y*speed,r*Math.sin(theta)*speed);
        params.push(k*1.48,t*.047,(i*.231)%1);
        const c=new T.Color(pal[(k+(i%13===0?1:0))%pal.length]);
        colors.push(c.r,c.g,c.b);
      }
    }
  }
  particles('礼花 · 八组轮放', {position:[3,position],velocity:[3,motion],phase:[3,params],hue:[3,colors]},`
    uniform float clock;attribute vec3 velocity,phase,hue;varying vec3 shade;varying float alpha;
    void main(){
      float t=mod(clock+2.05-phase.x+11.84,11.84)-phase.y;
      float life=clamp(t,0.,3.25),drag=1.9*(1.-exp(-.68*life));
      vec3 p=position+velocity*drag; p.y-=1.55*life*life;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      alpha=step(0.,t)*(1.-smoothstep(1.25,3.25,t))*(1.-phase.y*2.6)*
        (.78+.22*sin(life*15.+phase.z*19.));
      shade=mix(vec3(3.5,2.4,1.65),hue*3.0,smoothstep(.05,.30,life));
      gl_PointSize=clamp((480.-800.*phase.y)/max(5.,-mv.z),1.15,4.4);
    }`);
  const jets=[],vel=[],stream=[];
  for(let i=0;i<42;i++){
    const a=i*Math.PI*2/42;
    for(let j=0;j<82;j++){
      jets.push(-4+Math.cos(a)*19.3,3.2,-323+Math.sin(a)*9.0);
      vel.push(Math.cos(a)*2.3,11.2+(i%3)*1.05,Math.sin(a)*2.3);
      stream.push(j/82,(i%7)/7,i);
    }
  }
  particles('喷泉 · 环形水束',{position:[3,jets],velocity:[3,vel],phase:[3,stream]},`
    uniform float clock;attribute vec3 velocity,phase;varying vec3 shade;varying float alpha;
    void main(){float age=fract(phase.x+clock*.49);
      float spread=.68+.26*sin(clock*.45+phase.z*.25);
      vec3 p=position+vec3(velocity.x*age*2.,velocity.y*4.*age*(1.-age)*spread,velocity.z*age*2.);
      p.x+=.14*sin(31.*age+phase.z);vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      shade=mix(vec3(.47,.77,.98),vec3(1.0,.52,.20),phase.y)*1.7;
      alpha=.40*(1.-smoothstep(.86,1.,age));gl_PointSize=clamp(250./max(-mv.z,3.),1.,3.8);
    }`,T.NormalBlending);
  // Irregular translucent water jets make a fan across the front of the island stage.
  const screen=new T.Mesh(new T.PlaneGeometry(22,11),
    new T.ShaderMaterial({uniforms:{clock},transparent:true,depthWrite:false,side:T.DoubleSide,
      vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform float clock;varying vec2 st;
        void main(){
          vec2 uv=vec2(st.x*2.-1.,st.y);float edge=max(0.,1.-pow(abs(uv.x),2.2));
          edge+=.025*sin(56.*uv.x+clock*4.)+.014*cos(148.*uv.x-clock*2.3);
          float fill=smoothstep(0.,.12,edge-uv.y)*smoothstep(0.,.09,uv.y);
          float streams=.40+.32*sin(118.*uv.x+uv.y*1.9+clock*.6)+.22*sin(251.*uv.x-uv.y*7.-clock);
          float spray=.81+.19*sin(57.*uv.y+clock*8.+sin(135.*uv.x));
          vec2 p=vec2(uv.x*1.75,uv.y-.47);
          float moon=(1.-smoothstep(.21,.24,length(p)))*smoothstep(.14,.18,length(p-vec2(.09,.06)));
          float alpha=fill*(.12+.17*streams+.28*moon)*spray;
          if(alpha<.025)discard;
          gl_FragColor=vec4(mix(vec3(.22,.55,.70),vec3(1.9,.99,.41),moon),alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`}));
  screen.name='剧场前沿 · 水幕月牙投影';screen.position.set(-4,8.67,-315.6);root.add(screen);
  const beamMat=new T.ShaderMaterial({uniforms:{clock},transparent:true,side:T.DoubleSide,depthWrite:false,
    blending:T.AdditiveBlending,vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float clock;varying vec2 st;void main(){
      float a=.064*pow(1.-st.y,1.8)*(.78+.22*sin(clock*.43+st.y*2.));
      gl_FragColor=vec4(mix(vec3(.68,.42,.94),vec3(.66,.86,1.),st.y),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const beams=new T.InstancedMesh(new T.CylinderGeometry(2.2,.09,1,10,1,true).translate(0,.5,0),beamMat,12);
  // ShaderMaterial does not apply instanceMatrix implicitly.
  beamMat.vertexShader=beamMat.vertexShader.replace('modelViewMatrix*vec4','modelViewMatrix*instanceMatrix*vec4');
  beams.frustumCulled=false;beams.name='月幕剧场 · 十二束舞台光';root.add(beams);
  const sample=new T.Object3D(),up=new T.Vector3(0,1,0),v=new T.Vector3();
  registerUpdate((time,isNight)=>{
    if(!isNight)return;
    clock.value=time;
    for(let i=0;i<12;i++){
      const a=Math.PI*2*i/12;
      v.set(Math.cos(a+time*.036)*.45,1,Math.sin(a+time*.036)*.31).normalize();
      sample.position.set(-4+Math.cos(a)*9,9,-330+Math.sin(a)*6);
      sample.quaternion.setFromUnitVectors(up,v);sample.scale.set(1,44+i%3*4,1);
      sample.updateMatrix();beams.setMatrixAt(i,sample.matrix);
    }
    beams.instanceMatrix.needsUpdate=true;
  });
}
