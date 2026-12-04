import { ACESFilmicToneMapping, Box3, DirectionalLight, HemisphereLight, MathUtils, MeshStandardMaterial, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import {canFitWardrobePart,isCustomVisitor,normalizeWardrobe,wearsOriginalCostume,WARDROBE_DEFAULT,WARDROBE_PARTS} from './wardrobe.js';
import {FACE_HAIR_TONES,FACE_SHAPE_FIELDS,FACE_SKIN_TONES,normalizeFaceShape} from './face-shape.js';
import {createWardrobePhotoInput} from './wardrobe-photo-input.js';

export function createWardrobeRoom(dialog,{getArt,onWear}) {
  const form=dialog.querySelector('[data-parts]');
  const viewport=dialog.querySelector('[data-preview]');
  const status=dialog.querySelector('[data-wardrobe-status]');
  const title=dialog.querySelector('#wardrobe-title');
  const apply=dialog.querySelector('[data-wear]');
  const turn=dialog.querySelector('[data-turn]');
  const clayToggle=dialog.querySelector('[data-clay]');
  const modes=[...dialog.querySelectorAll('[data-mode]')];
  const library=dialog.querySelector('[data-collection]');
  const sculpt=dialog.querySelector('[data-sculpt]');
  const photo=dialog.querySelector('[data-photo]');
  const baseGroup=dialog.querySelector('[data-base]'),baseChoices=[...baseGroup.querySelectorAll('[data-base-choice]')];
  const figure=library.querySelector('[name=collection-character]'),variant=library.querySelector('[name=collection-variant]');
  const labels={character:'人物',outfit:'套装',head:'头饰',bag:'随身挂件',face:'面饰与彩妆'};
  const controls={};
  const faceControls={};
  let renderer,actor,scene,camera,clay,frame=0,revision=0,draft,fitted,visitorBase='visitor';
  const visitorFaces=new Map();
  let beforeEntry=false,pending=false,angle=Math.PI,mode='wear',collection,entries;
  const photoInput=createWardrobePhotoInput(photo,shape=>{
    draft=normalizeWardrobe({...draft,faceShape:shape});
    visitorFaces.set(draft.character,draft.faceShape);
    switchMode('sculpt','已生成可编辑的造型，可以微调五官或搭配装扮。',false);
  });
  const bounds=new Box3(),pieceBounds=new Box3();
  function measureVisibleModel(root){
    bounds.makeEmpty();
    root.updateWorldMatrix(true,true);
    root.traverseVisible(mesh=>{
      if(!mesh.isMesh)return;
      if(mesh.isSkinnedMesh)mesh.computeBoundingBox();
      else if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      pieceBounds.copy(mesh.isSkinnedMesh?mesh.boundingBox:mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      bounds.union(pieceBounds);
    });
  }
  function frameModel(){
    if(bounds.isEmpty()||!camera)return;
    if(mode==='sculpt'||mode==='photo'){
      const height=bounds.max.y-bounds.min.y;
      const y=bounds.max.y-height*.084;
      const distance=Math.max(.50,.145/camera.aspect/Math.tan(MathUtils.degToRad(camera.fov*.5)));
      camera.position.set(0,y+.018,distance);camera.lookAt(0,y,0);
      return;
    }
    const y=(bounds.min.y+bounds.max.y)*.5;
    const radius=Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x),Math.abs(bounds.min.z),Math.abs(bounds.max.z));
    const halfExtent=Math.max((bounds.max.y-bounds.min.y)*.5,radius/camera.aspect);
    const distance=radius+1.10*halfExtent/Math.tan(MathUtils.degToRad(camera.fov*.5));
    camera.position.set(0,y+.06,distance);camera.lookAt(0,y,0);
  }
  for(const [slot,items] of Object.entries(WARDROBE_PARTS)){
    const label=document.createElement('label'),select=document.createElement('select');
    select.name=slot;
    label.append(labels[slot],select);
    for(const [id,name] of Object.entries(items))select.add(new Option(name,id));
    form.append(label);
    controls[slot]=select;
    select.onchange=()=>{
      if(slot==='character')selectCharacter(select.value);
      else {
        draft=normalizeWardrobe({...draft,[slot]:select.value});
        refresh();
      }
    };
  }
  for(const button of baseChoices)button.onclick=()=>{
    const character=button.dataset.baseChoice;
    if(pending||character===draft.character)return;
    if(mode==='photo')photoInput.close();
    selectCharacter(character);
  };
  function syncBaseChoices(){
    for(const button of baseChoices)button.setAttribute('aria-pressed',String(button.dataset.baseChoice===visitorBase));
  }
  function selectCharacter(character){
    if(isCustomVisitor(character))visitorBase=character;
    draft=normalizeWardrobe({...draft,character,faceShape:visitorFaces.get(character)});
    syncBaseChoices();
    if(mode==='sculpt')syncFaceControls();
    refresh();
  }
  function setClay(enabled){
    if(scene)scene.overrideMaterial=enabled?clay:null;
    clayToggle.setAttribute('aria-pressed',String(enabled));
    clayToggle.textContent=enabled?'看上色效果':'看白模';
  }
  function readFaceControls(){
    const shape=Object.fromEntries(Object.entries(faceControls).map(([name,input])=>[name,input.type==='range'?input.valueAsNumber:input.value]));
    draft=normalizeWardrobe({...draft,faceShape:shape});
    visitorFaces.set(draft.character,draft.faceShape);
    if(fitted&&actor?.setFaceShape){
      fitted=draft;
      actor.setFaceShape(normalizeFaceShape(draft.faceShape));
    }else if(fitted)refresh();
  }
  function syncFaceControls(){
    const shape=normalizeFaceShape(draft.faceShape);
    for(const [name,input] of Object.entries(faceControls))input.value=String(shape[name]);
  }
  for(const [name,text] of Object.entries(FACE_SHAPE_FIELDS)){
    const label=document.createElement('label'),input=document.createElement('input');
    label.append(text,input);
    input.type='range';input.name=name;input.min=-1;input.max=1;input.step=.01;input.value=0;
    input.oninput=readFaceControls;
    faceControls[name]=input;
    sculpt.querySelector('[data-face-sliders]').append(label);
  }
  for(const [name,tones] of Object.entries({skin:FACE_SKIN_TONES,hair:FACE_HAIR_TONES})){
    const select=sculpt.querySelector('[name='+name+']');
    for(const [id,label] of Object.entries(tones))select.add(new Option(label,id));
    faceControls[name]=select;
    select.onchange=()=>{setClay(false);readFaceControls();};
  }
  sculpt.querySelector('[data-reset-face]').onclick=()=>{
    draft=normalizeWardrobe({...draft,faceShape:undefined});
    visitorFaces.delete(draft.character);
    syncFaceControls();readFaceControls();
  };
  clayToggle.onclick=()=>setClay(clayToggle.getAttribute('aria-pressed')!=='true');
  function switchMode(next,message,showClay=next==='sculpt'){
    if(mode==='photo'&&next!=='photo')photoInput.close();
    mode=next;angle=Math.PI;
    const usesBase=mode==='sculpt'||mode==='photo';
    if(usesBase&&!isCustomVisitor(draft.character)){
      draft=normalizeWardrobe({...WARDROBE_DEFAULT,character:visitorBase,faceShape:visitorFaces.get(visitorBase)});
    }
    for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
    form.hidden=mode!=='wear';library.hidden=mode!=='collection';sculpt.hidden=mode!=='sculpt';photo.hidden=mode!=='photo';
    baseGroup.hidden=!usesBase;
    syncBaseChoices();
    clayToggle.hidden=mode!=='sculpt';
    if(mode==='sculpt')syncFaceControls();
    setClay(showClay);
    refresh(message);
  }
  for(const button of modes)button.onclick=()=>{if(!pending&&mode!==button.dataset.mode)switchMode(button.dataset.mode);};
  function updateVariants(){
    const item=entries.find(entry=>entry.id===figure.value);
    variant.replaceChildren(...item.variants.map((style,i)=>new Option(style.name,String(i))));
    variant.disabled=item.variants.length===1;
  }
  figure.onchange=()=>{updateVariants();refresh();};
  variant.onchange=()=>refresh();
  async function refresh(message){
    const generation=++revision;
    actor?.dispose();actor=null;fitted=null;
    apply.hidden=false;apply.disabled=true;
    try{
      if(mode==='collection'){
        status.textContent='正在打开馆藏…';
        collection??=await import('./wardrobe-collection.js');
        if(generation!==revision)return;
        if(!entries){
          const list=await collection.listWardrobeCollection();
          if(generation!==revision)return;
          entries=list;
          figure.replaceChildren(...list.map(entry=>new Option(entry.name,entry.id)));
          updateVariants();
        }
        const style=entries.find(entry=>entry.id===figure.value).variants[Number(variant.value)];
        if(style.character&&getArt().hasVisitor){
          fitted=normalizeWardrobe({character:style.character});
          actor=getArt().create({appearance:fitted});
          await actor.wardrobeReady;
          if(generation!==revision)return;
          status.textContent='穿戴后可用这套造型入园。';apply.disabled=false;
        }else{
          const preview=await collection.createCollectionPreview(style);
          if(generation!==revision){preview.dispose();return;}
          actor=preview;angle=0;apply.hidden=true;status.textContent=style.previewReason?'仅供预览 · '+style.previewReason:'馆藏原型预览';
        }
      }else{
        for(const [slot,select] of Object.entries(controls)){
          select.value=draft[slot]??'none';
          select.parentElement.hidden=slot!=='character'&&wearsOriginalCostume(draft.character) ||
            slot==='face'&&(!canFitWardrobePart(draft.character,slot,'none')||draft.head==='mask');
          if(slot==='head')for(const option of select.options)option.disabled=!canFitWardrobePart(draft.character,slot,option.value);
        }
        status.textContent='正在试穿…';
        fitted=draft;
        const preview=mode==='sculpt'||mode==='photo'?{...WARDROBE_DEFAULT,character:draft.character,faceShape:draft.faceShape}:fitted;
        actor=getArt().create({appearance:preview});
        await actor.wardrobeReady;
        if(generation!==revision)return;
        fitted=draft;
        if(mode==='sculpt')actor.setFaceShape?.(normalizeFaceShape(draft.faceShape));
        status.textContent=message??(wearsOriginalCostume(draft.character)?'此角色穿着原装入园。':'');
        apply.disabled=false;
      }
      scene.add(actor.group);actor.group.rotation.y=angle;
      actor.update(0,{time:performance.now()/1000});
      // SkinnedMesh updates its inverse bind transform in updateMatrixWorld.
      // Quantized imported meshes otherwise measure only fractions of a mm
      // before the first render, putting the mirror's target at shoe height.
      scene.updateMatrixWorld(true);
      measureVisibleModel(actor.group.getObjectByName('wardrobe-character-'+fitted?.character)??actor.group);
      frameModel();
    }catch{
      if(generation!==revision)return;
      status.textContent='模型加载失败，请重新选择。';
    }
  }
  function show(appearance,{preEntry=false}={}) {
    beforeEntry=preEntry;
    draft=normalizeWardrobe(appearance);
    const {hasVisitor,hasFemaleVisitor}=getArt();
    visitorFaces.clear();
    if(draft.character==='visitor-female'&&!hasFemaleVisitor)draft=normalizeWardrobe({...draft,character:'visitor'});
    if(!hasVisitor)draft=normalizeWardrobe({...draft,character:'skeleton'});
    visitorBase=isCustomVisitor(draft.character)?draft.character:'visitor';
    visitorFaces.set(visitorBase,draft.faceShape);
    for(const option of controls.character.options)option.disabled=option.value==='visitor-female'?!hasFemaleVisitor:!hasVisitor&&option.value!=='skeleton';
    for(const button of baseChoices)button.disabled=button.dataset.baseChoice==='visitor-female'&&!hasFemaleVisitor;
    for(const button of modes)if(button.dataset.mode==='sculpt'||button.dataset.mode==='photo')button.disabled=!hasVisitor;
    pending=false;form.disabled=false;library.disabled=false;sculpt.disabled=false;photo.disabled=false;turn.disabled=false;angle=Math.PI;
    title.textContent=beforeEntry?'创建游园形象':'月影换装室';
    apply.textContent=beforeEntry?'保存入园造型':'穿戴并返回';
    try{
      renderer=new WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
      renderer.toneMapping=ACESFilmicToneMapping;
      viewport.replaceChildren(renderer.domElement);
      scene=new Scene();
      clay=new MeshStandardMaterial({color:0xdadbd5,roughness:.82});
      const fill=new HemisphereLight(0xfff2dd,0xaaa5a6,2);
      const key=new DirectionalLight(0xffe4c3,2.5);key.position.set(2,4,3);
      const rim=new DirectionalLight(0xb5d1ff,2);rim.position.set(-2,2,-2);
      scene.add(fill,key,rim);
      camera=new PerspectiveCamera(34,1,.02,12);
      camera.position.set(0,1.06,3.65);camera.lookAt(0,.96,0);
      switchMode(beforeEntry&&isCustomVisitor(draft.character)?'sculpt':'wear');
      let last=0,prevWidth=0,prevHeight=0;
      function draw(time){
        frame=requestAnimationFrame(draw);
        if(time-last<33)return;
        const w=viewport.clientWidth,h=viewport.clientHeight;
        if(!w||!h)return;
        if(w!==prevWidth||h!==prevHeight){
          prevWidth=w;prevHeight=h;renderer.setSize(w,h,false);
          camera.aspect=w/h;camera.updateProjectionMatrix();frameModel();
        }
        const elapsed=Math.min(.09,(time-last)/1000);
        last=time;actor?.update(elapsed,{time:time/1000});
        renderer.render(scene,camera);
      }
      frame=requestAnimationFrame(draw);
    }catch{
      status.textContent='试衣镜暂时无法显示，请关闭后再试。';
      apply.disabled=true;
    }
  }
  turn.onclick=()=>{angle+=mode==='sculpt'||mode==='photo'?Math.PI/6:Math.PI/2;if(actor)actor.group.rotation.y=angle;};
  apply.onclick=()=>{
    if(!fitted||pending||apply.disabled)return;
    photoInput.close();
    pending=true;apply.disabled=true;form.disabled=true;library.disabled=true;sculpt.disabled=true;photo.disabled=true;turn.disabled=true;
    status.textContent=beforeEntry?'正在保存…':'正在穿戴…';onWear({...fitted},{beforeEntry});
  };
  dialog.addEventListener('close',()=>{
    ++revision;pending=false;
    photoInput.close();
    cancelAnimationFrame(frame);actor?.dispose();actor=null;
    clay?.dispose();clay=null;
    renderer?.dispose();renderer?.forceContextLoss();renderer=null;
    viewport.replaceChildren();scene=null;
  });
  function acknowledge(error) {
    if(!dialog.open)return;
    if(!error){dialog.close();return;}
    pending=false;form.disabled=false;library.disabled=false;sculpt.disabled=false;photo.disabled=false;apply.disabled=false;turn.disabled=false;
    status.textContent=error;
  }
  return {show,acknowledge};
}
