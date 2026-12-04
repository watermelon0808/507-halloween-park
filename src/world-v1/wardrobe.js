import { WARDROBE_GUESTS } from './wardrobe-guests.js';
import {LEGACY_WARDROBE_BOUNDS} from './wardrobe-placement.js';
import {SLIME_WARDROBE_ENTRIES} from './slime-catalog.js';
import {FESTIVAL_WARDROBE_ENTRIES} from './festival-catalog.js';
import {faceShapeKey,normalizeFaceShape} from './face-shape.js';

// The full-world archive retains the original arrival floor.
export const WARDROBE_TAILOR = [-41, 4.025, 32];
export const WARDROBE_STORAGE = 'twilight.visitor.wardrobe.v1';
export const CUSTOM_VISITOR_BASES = Object.freeze({visitor:'男生','visitor-female':'女生'});
export const WARDROBE_PARTS = {
  character: {...Object.fromEntries(Object.entries(CUSTOM_VISITOR_BASES).map(([id,label])=>[id,`日间游客 · ${label}`])), skeleton:'经典骷髅', ...Object.fromEntries(Object.entries(WARDROBE_GUESTS).map(([id,guest])=>[id,guest.label])), ...SLIME_WARDROBE_ENTRIES, ...FESTIVAL_WARDROBE_ENTRIES},
  outfit: {day:'日常装', velvet:'酒红礼装 · 波点领带', jade:'青绿游园装 · 珠链'},
  head: {none:'不戴头饰', hat:'舞会礼帽', cap:'游客便帽', mask:'月影面具', peony:'牡丹发簪', halo:'环形光饰', 'foam-blade':'泡沫刀头箍'},
  bag: {none:'不带挂件', pack:'旅行背包', pouch:'腰包', kinchaku:'金边束口袋', ema:'绘马腰牌'},
  face: {none:'不加面饰', 'raven-mask':'乌鸦眼罩', 'ghost-paint':'月影鬼脸妆'},
};
export const WARDROBE_DEFAULT = Object.freeze({character:'visitor', outfit:'day', head:'none', bag:'none'});
const neutralFaceKey=faceShapeKey();
export function isCustomVisitor(character) {
  return Object.hasOwn(CUSTOM_VISITOR_BASES,character);
}
export function wearsOriginalCostume(character) {
  return Object.hasOwn(WARDROBE_PARTS.character,character) && !isCustomVisitor(character) && character!=='skeleton';
}
export function canFitWardrobePart(character,slot,id) {
  if(slot==='face'||id==='foam-blade')return isCustomVisitor(character);
  return true;
}
export function normalizeWardrobe(value) {
  const result=Object.fromEntries(Object.entries(WARDROBE_PARTS).map(([slot, items]) =>
    [slot, typeof value?.[slot] === 'string' && Object.hasOwn(items,value[slot]) ? value[slot] : WARDROBE_DEFAULT[slot]??'none']));
  if(wearsOriginalCostume(result.character))return {...WARDROBE_DEFAULT,character:result.character};
  if(!canFitWardrobePart(result.character,'head',result.head))result.head=WARDROBE_DEFAULT.head;
  if(result.face==='none'||!canFitWardrobePart(result.character,'face',result.face)||result.head==='mask')delete result.face;
  if(isCustomVisitor(result.character)&&value?.faceShape){
    const shape=normalizeFaceShape(value.faceShape);
    if(faceShapeKey(shape)!==neutralFaceKey)result.faceShape=shape;
  }
  return result;
}
export function wardrobeKey(value){
  const {character,outfit,head,bag,face='none',faceShape}=value??WARDROBE_DEFAULT;
  const sculpt=isCustomVisitor(character)&&faceShape?'|'+faceShapeKey(faceShape):'';
  return character+'|'+outfit+'|'+head+'|'+bag+'|'+face+sculpt;
}
export function isInsideWardrobe(p,room) {
  const b=room?.bounds??LEGACY_WARDROBE_BOUNDS;
  return !!p&&p.x>=b.minX&&p.x<=b.maxX&&p.z>=b.minZ&&p.z<=b.maxZ&&p.y>=b.minY&&p.y<b.maxY;
}
export function readWardrobe(storage) {
  try {return normalizeWardrobe(JSON.parse(storage.getItem(WARDROBE_STORAGE)));} catch {return {...WARDROBE_DEFAULT};}
}
