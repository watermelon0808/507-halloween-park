import fs from 'node:fs';
import path from 'node:path';

const game = path.resolve(process.argv[2]);
const candidate = path.resolve(import.meta.dirname, '..');
const candidateParent = '/public/char001';
const runtimeFolder = path.join(game, candidateParent, '03-编辑器');
const runtimeModels = path.join(game, candidateParent, '02-角色');

function replace(file, pairs) {
  const destination = path.join(game, file);
  let source = fs.readFileSync(destination, 'utf8');
  for (const [before, after] of pairs) {
    if (!source.includes(before)) throw Error(`Missing expected anchor in ${file}: ${before.slice(0, 75)}`);
    source = source.replace(before, () => after);
  }
  fs.writeFileSync(destination, source);
}

fs.mkdirSync(runtimeFolder, {recursive:true});
fs.mkdirSync(runtimeModels, {recursive:true});
fs.cpSync(path.join(candidate, '03-编辑器'), runtimeFolder, {recursive:true, filter: source => !/(?:preflight\.json|motion-audit\.mjs|extract-motion-driver\.py)$/.test(source)});
fs.cpSync(path.join(candidate, 'src'), path.join(game, candidateParent, 'src'), {recursive:true});
fs.cpSync(path.join(candidate, 'assets'), path.join(game, candidateParent, 'assets'), {recursive:true});
fs.copyFileSync(path.join(import.meta.dirname, 'avatar-adapter.js'), path.join(runtimeFolder, 'avatar-adapter.js'));
for (const file of ['controls.json','male.glb','female.glb','male-morph-report.json','female-morph-report.json']) {
  const source = path.join(candidate, '02-角色', file);
  if (fs.existsSync(source)) fs.copyFileSync(source, path.join(runtimeModels, file));
}
fs.cpSync(path.join(candidate, '02-角色', '配饰'), path.join(runtimeModels, '配饰'), {recursive:true});
fs.cpSync(path.join(candidate, '02-角色', '发型'), path.join(runtimeModels, '发型'), {recursive:true,
  filter: source => !/\.(blend|py|log|md)$/i.test(source) && !source.includes('__pycache__')});
if(process.argv.includes('--assets-only'))process.exit(0);
const runtimeImport = '../../public/char001/03-编辑器/';
replace('world-v1-server.mjs', [['20261204-507-006-R1', '20261204-507-CHAR001-H']]);
replace('src/world-v1/wardrobe.js', [
  ['// The full-world archive', `import {normalizeProfile,profileKey} from '${runtimeImport}character-profile.js';\n\n// The full-world archive`],
  ['export function normalizeWardrobe(value) {', `export function normalizeWardrobe(value) {
  if(value?.character==='char001-male'||value?.character==='char001-female'){
    const base=value.character==='char001-female'?'female':'male';
    return {...WARDROBE_DEFAULT,character:value.character,char001:normalizeProfile({...value.char001,base})};
  }`],
  ['export function wardrobeKey(value){', `export function wardrobeKey(value){
  if(value?.char001)return value.character+'|'+profileKey(value.char001);`],
]);
replace('src/world-v1/guest-avatar.js', [
  ['export {GUEST_MODELS}', `import {engineBoneMap} from '${runtimeImport}character-motion.js';\nexport {GUEST_MODELS}`],
  [`.test(b.name));\n const include=`, `.test(b.name)||/^(upperarm|lowerarm|hand|(?:index|middle|ring|pinky|thumb)_0[1-3])_[lr]$/.test(b.name));\n const include=`],
  ['  result.setIndex(triangles);', '  result.morphAttributes=g.morphAttributes;result.morphTargetsRelative=g.morphTargetsRelative;\n  result.setIndex(triangles);'],
  [" const entry=WARDROBE_GUESTS[id],human=id==='gojo';\n const family=human?", " const entry=WARDROBE_GUESTS[id],human=id==='gojo',candidate=id.startsWith('char001-');\n const family=candidate?Object.entries(engineBoneMap):human?"],
  ['if(!bone&&human&&gojoFinger.test(key))continue;', 'if(!bone&&(human||candidate)&&gojoFinger.test(key))continue;'],
  ['mascotPose,claspedPose,wingMixer;', 'mascotPose,claspedPose,wingMixer,releaseAppearance;'],
  ['const scale=entry?.height?', "const scale=candidate?1:entry?.height?"],
  ['  guestBones={};', '  releaseAppearance=asset.configure?.(model,firstPerson);\n  guestBones={};'],
  ["  driver.getObjectByName('VisitorArms').visible=false;", "  mount.userData.characterProfile=model.userData.char001Profile;\n  driver.getObjectByName('VisitorArms').visible=false;"],
  ['disposed=true;wingMixer?.stopAllAction();', 'disposed=true;releaseAppearance?.();wingMixer?.stopAllAction();'],
]);
replace('src/world-v1/player-art.js', [
  ['const visitorUrl=', `import {loadGameCharacter} from '${runtimeImport}avatar-adapter.js';\n\nconst visitorUrl=`],
  ['{guest,faceShape:appearance.faceShape}', '{guest,faceShape:appearance.faceShape,loadGuest:appearance.char001?()=>loadGameCharacter(appearance.char001):undefined}'],
  ['const {character,faceShape}=normalizeWardrobe(appearance);','const {character,faceShape,char001}=normalizeWardrobe(appearance);'],
  ['undefined:character,faceShape})','undefined:character,faceShape,loadGuest:char001?()=>loadGameCharacter(char001):undefined})'],
]);
replace('src/world-v1/client.js', [
  ['readWardrobe, WARDROBE_STORAGE', 'readWardrobe, normalizeWardrobe, WARDROBE_STORAGE'],
  ['let savedAppearance=readWardrobe(localStorage),handsCharacter=savedAppearance.character,handsAppearance=wardrobeKey(savedAppearance);', `const candidateUrl=new URL(location.href);
const candidateKey='twilight.visitor.wardrobe.char001.h1';
let savedAppearance=readWardrobe(localStorage);
try{
 const previous=localStorage.getItem(candidateKey);
 if(previous)savedAppearance=normalizeWardrobe(JSON.parse(previous));
 const incoming=candidateUrl.searchParams.get('appearance');
 if(incoming?.length>0&&incoming.length<10000){
   const char001=JSON.parse(incoming);
   savedAppearance=normalizeWardrobe({character:char001?.base==='female'?'char001-female':'char001-male',char001});
 }
 if(candidateUrl.searchParams.get('avatar')==='legacy')savedAppearance=normalizeWardrobe(null);
 if(incoming||candidateUrl.searchParams.has('avatar'))localStorage.setItem(candidateKey,JSON.stringify(savedAppearance));
}catch(error){console.warn('候选外观读取失败，已保留已保存造型。',error);}
candidateUrl.searchParams.delete('appearance');candidateUrl.searchParams.delete('avatar');
history.replaceState(null,'',candidateUrl);
let handsCharacter=savedAppearance.character,handsAppearance=wardrobeKey(savedAppearance);`],
  ['localStorage.setItem(WARDROBE_STORAGE,JSON.stringify(appearance))', 'localStorage.setItem(candidateKey,JSON.stringify(appearance))'],
  ["openDialog('#wardrobe');wardrobeRoom.show(savedAppearance,{preEntry:true});", "const edit=new URL('/public/char001/03-编辑器/index.html',location.origin);\n edit.searchParams.set('game',location.origin);\n const room=candidateUrl.searchParams.get('room');if(room)edit.searchParams.set('room',room);\n if(savedAppearance.char001)edit.searchParams.set('profile',JSON.stringify(savedAppearance.char001));\n location.assign(edit);"],
  ['window.worldV1Review.fireHitFeedback=', `window.worldV1Review.characterCandidates=()=>Array.from(actors.entries(),([id,{avatar}])=>{
     const mount=avatar.group.getObjectsByProperty('type','Group').find(n=>n.userData.characterProfile);
     return {id,visible:avatar.group.visible,profile:mount?.userData.characterProfile??null,
       palms:['left','right'].map(side=>avatar.guestSkin?.palm(side)?.getWorldPosition(new THREE.Vector3()).toArray()??null)};
   });
   window.worldV1Review.fireHitFeedback=`],
]);
