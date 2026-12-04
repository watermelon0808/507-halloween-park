const toggle = document.createElement('button');
toggle.id = 'vfx001-toggle';
toggle.textContent = '夜雾调试';
toggle.setAttribute('aria-controls','vfx001-panel');
toggle.setAttribute('aria-expanded','false');
const panel=document.createElement('aside');
panel.id='vfx001-panel';
panel.hidden=true;
panel.setAttribute('aria-label','夜雾调试');
const head=document.createElement('header');
head.textContent='夜雾调试';
const close=document.createElement('button');
close.textContent='关闭';
head.append(close);
panel.append(head);
const fields=new Map();
const add=(key,name,input,read,write) => {
  const row=document.createElement('label'),caption=document.createElement('span');
  caption.textContent=name;
  row.append(caption,input);panel.append(row);
  input.addEventListener('input',()=>{const api=window.parkVfx001;if(api){const settings=api.set({[key]:read()});write(settings[key]);}});
  fields.set(key,write);
  return row;
};
const on=document.createElement('input');on.type='checkbox';
add('enabled','空间夜雾',on,()=>on.checked,v=>on.checked=v);
const quality=document.createElement('select');
for(const [v,n] of [['auto','跟随游戏'],['high','高'],['medium','中'],['low','低']])quality.add(new Option(n,v));
add('quality','雾效画质',quality,()=>quality.value,v=>quality.value=v);
for(const [key,name,lo,hi,step] of [
 ['density','浓度',0,3,.05],['height','高度',.25,3,.05],['extent','范围',.4,2,.05],
 ['noiseScale','雾团纹理尺度',.2,4,.05],['speed','流速',0,3,.05],['windAngle','风向偏转',-180,180,1],
 ['scattering','灯光散射',0,3,.05],['edge','边缘衰减',.4,2.5,.05],['nightWeight','夜间权重',0,1.5,.05]
]){
  const input=document.createElement('input'),out=document.createElement('output');
  input.type='range';input.min=lo;input.max=hi;input.step=step;
  const row=add(key,name,input,()=>input.valueAsNumber,v=>{input.value=v;out.value=key==='windAngle'?v+'°':v.toFixed(2);});
  row.append(out);
}
const tint=document.createElement('input');tint.type='color';
add('tint','整体色调乘色',tint,()=>tint.value,v=>tint.value=v);
const reset=document.createElement('button');reset.textContent='恢复 B 方案';
panel.append(reset);
function sync(settings){if(settings)for(const [key,write] of fields)write(settings[key]);}
function display(flag){
  panel.hidden=!flag;toggle.setAttribute('aria-expanded',String(flag));
  if(flag){document.exitPointerLock?.();sync(window.parkVfx001?.stats().settings);close.focus();}else toggle.focus();
}
toggle.addEventListener('click',()=>display(panel.hidden));
close.addEventListener('click',()=>display(false));
reset.addEventListener('click',()=>sync(window.parkVfx001?.reset()));
for(const ev of ['pointerdown','pointerup','click','keydown','keyup','wheel'])panel.addEventListener(ev,e=>{
  e.stopPropagation();
  if(ev==='keydown' && e.key==='Escape')display(false);
});
document.body.append(toggle,panel);
