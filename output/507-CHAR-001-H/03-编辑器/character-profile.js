import manifest from '../02-角色/controls.json' with {type:'json'};
import {hairChoices,validHairStyle} from './hair-library.js';

export const controls=manifest.controls;
export const profileId='twilight.char001.h1';
export const stagingStorage='twilight.char001.h1';
export const costumes={graphite:{label:'石墨基础装',color:0x78828e},petrol:{label:'雾青游园装',color:0x579ca0},merlot:{label:'紫红夜游装',color:0xa65f81},stone:{label:'暖灰休闲装',color:0xb49d7d}};
export const skin={fair:{label:'浅米',color:0xfff4ed},peach:{label:'暖米',color:0xffe0cd},honey:{label:'蜜糖',color:0xd6ad89},brown:{label:'暖棕',color:0xac8068},deep:{label:'深棕',color:0x876149}};
export const hair={coal:{label:'墨黑',color:0xb6aec6},chestnut:{label:'栗棕',color:0xe4b397},bronze:{label:'铜棕',color:0xf0b17d},ash:{label:'灰棕',color:0xb4bbd1},plum:{label:'冷梅棕',color:0xdb9ec5}};
export const eyes={hazel:{label:'榛棕',color:0xffeace},ink:{label:'墨棕',color:0xd3d1d0},green:{label:'灰绿',color:0xbcdfaf},blue:{label:'冷灰蓝',color:0xaec8e4}};
const looks=['base','evening'];
const decorations=['none','raven-mask','foam-blade','ghost-paint'];
export const defaultProfile=Object.freeze({schema:1,base:'male',shape:{},tone:'peach',hair:'coal',eyes:'hazel',outfit:'graphite',style:'base',accessory:'none',makeup:0});

const valueIn=(value,items,fallback)=>Object.hasOwn(items,value)?value:fallback;
const unit=(n,min=-1,max=1)=>Number.isFinite(n)?Math.round(Math.max(min,Math.min(max,n))*100)/100||0:0;
export function normalizeProfile(input){
  const raw=input&&typeof input==='object'?input:{};
  const base=raw.base==='female'?'female':'male';
  const shape={};
  for(const channel of controls){
    const value=unit(raw.shape?.[channel.id],channel.negative?-1:0);
    if(value)shape[channel.id]=value;
  }
  return {schema:1,base,shape,tone:valueIn(raw.tone,skin,defaultProfile.tone),hair:valueIn(raw.hair,hair,base==='female'?'chestnut':defaultProfile.hair),
    hairStyle:validHairStyle(base,raw.hairStyle),hairTint:typeof raw.hairTint==='string'&&/^#[0-9a-f]{6}$/i.test(raw.hairTint)?raw.hairTint.toLowerCase():null,
    eyes:valueIn(raw.eyes,eyes,defaultProfile.eyes),outfit:valueIn(raw.outfit,costumes,base==='female'?'petrol':defaultProfile.outfit),
    style:looks.includes(raw.style)?raw.style:'base',accessory:decorations.includes(raw.accessory)?raw.accessory:'none',makeup:unit(raw.makeup,0,1)};
}
export function profileKey(p){return JSON.stringify(normalizeProfile(p));}
export function readProfile(storage){
  try{return normalizeProfile(JSON.parse(storage.getItem(stagingStorage)));}catch{return normalizeProfile();}
}

const male=[
  ['M01','清爽均衡',{height:.25,headWidth:-.15,shoulders:.10},'peach','coal','graphite'],
  ['M02','宽肩健壮',{weight:.30,shoulders:.74,chest:.52,muscle:.67,jawWidth:.45},'honey','coal','petrol'],
  ['M03','高挑窄脸',{height:.64,legLength:.62,weight:-.43,noseLength:.48,headWidth:-.45},'fair','ash','stone'],
  ['M04','圆脸亲和',{weight:.51,headWidth:.52,jawWidth:-.24,eyeSize:.32,lipFullness:.30},'peach','chestnut','merlot'],
  ['M05','矮壮利落',{height:-.63,legLength:-.40,forearms:.52,hips:.28,muscle:.41,noseWidth:.37},'brown','coal','stone'],
  ['M06','深目窄颊',{eyeSize:-.40,eyeSpacing:-.28,headWidth:-.26,ears:.44,noseLength:.50,chest:-.22},'deep','ash','petrol'],
  ['M07','运动线条',{thighs:.55,calves:.43,shoulders:.38,waist:-.25,eyeSpacing:.25,mouthWidth:.33},'honey','bronze','graphite'],
  ['M08','成熟方颌',{jawWidth:.63,headWidth:.28,mouthWidth:-.38,lipFullness:-.26,weight:.26,noseWidth:.40},'brown','chestnut','merlot'],
];
const female=[
  ['F01','轻盈自然',{height:.13,waist:-.18,headWidth:-.12},'peach','chestnut','petrol'],
  ['F02','运动舒展',{muscle:.48,shoulders:.42,forearms:.39,thighs:.48,noseWidth:.27},'honey','chestnut','merlot'],
  ['F03','圆面丰润',{weight:.47,hips:.54,waist:.32,jawWidth:-.27,eyeSize:.28,lipFullness:.41},'peach','coal','petrol'],
  ['F04','修长清冷',{height:.67,legLength:.58,weight:-.43,headWidth:-.39,eyeSpacing:.33,mouthWidth:-.22},'fair','ash','stone'],
  ['F05','小骨架灵动',{height:-.51,shoulders:-.38,hips:-.26,eyeSize:.49,noseLength:-.30,ears:.29},'honey','bronze','merlot'],
  ['F06','自然宽颧',{headWidth:.48,jawWidth:.30,noseWidth:.34,eyeSize:-.29,mouthWidth:.49},'brown','coal','graphite'],
  ['F07','匀称稳健',{hips:.45,calves:.52,chest:.25,waist:.19,lipFullness:.27,eyeSpacing:-.29},'deep','plum','stone'],
  ['F08','俐落窄颌',{jawWidth:-.48,noseLength:.28,headWidth:-.25,thighs:-.35,upperArms:-.29,shoulders:.28},'fair','coal','merlot'],
];
export const presets=Object.freeze({male,female});
export function fromPreset(base,index){
  const [,,shape,tone,hair,outfit]=presets[base][index];
  const styles=hairChoices(base),hairStyle=styles[index%styles.length]?.id;
  return normalizeProfile({base,shape,tone,hair,hairStyle,outfit});
}
