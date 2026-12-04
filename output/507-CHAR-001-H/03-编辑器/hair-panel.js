import {hair} from './character-profile.js';
import {hairAssetUrl,hairChoices} from './hair-library.js';

export function createHairPanel({onStyle,onTint}){
  const categories=document.querySelector('#hair-categories');
  const options=document.querySelector('#hair-options');
  const tint=document.querySelector('#hair-tint');
  const reset=document.querySelector('#hair-tint-reset');
  const empty=document.querySelector('#hair-empty');
  const feedback=document.querySelector('#hair-status');
  const cards=new Map();
  let base,selected,filter=null,result=null;

  tint.addEventListener('change',()=>onTint(tint.value));
  reset.addEventListener('click',()=>onTint(null));

  function applyFilter(){
    for(const button of categories.children)button.setAttribute('aria-pressed',String((button.dataset.category||null)===filter));
    for(const {button,style} of cards.values())button.hidden=Boolean(filter&&style.category!==filter);
  }

  function rebuild(type){
    base=type;
    filter=null;
    cards.clear();
    const styles=hairChoices(base);
    const filters=new Set(styles.map(style=>style.category).filter(Boolean));
    categories.hidden=filters.size<2;
    categories.replaceChildren(...[null,...filters].map(category=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=category||'全部';
      button.dataset.category=category||'';
      button.addEventListener('click',()=>{filter=category;applyFilter();});
      return button;
    }));
    options.replaceChildren(...styles.map(style=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='hair-option';
      button.dataset.hairStyle=style.id;
      button.addEventListener('click',()=>onStyle(style.id));

      const thumbnail=document.createElement('span');
      thumbnail.className='hair-thumb';
      thumbnail.setAttribute('aria-hidden','true');
      const placeholder=document.createElement('span');
      placeholder.textContent='暂无缩略图';
      thumbnail.append(placeholder);
      if(style.thumbnail){
        const image=document.createElement('img');
        image.alt='';
        image.decoding='async';
        image.loading='lazy';
        image.addEventListener('error',()=>image.remove(),{once:true});
        image.src=hairAssetUrl(style.thumbnail);
        thumbnail.append(image);
      }
      const label=document.createElement('span');
      label.className='hair-option-name';
      label.textContent=style.label;
      button.append(thumbnail,label);
      cards.set(style.id,{button,style});
      return button;
    }));
    empty.hidden=styles.length>0;
    applyFilter();
  }

  function renderStatus(){
    const state=result?.id===selected?result.status:'';
    const label=cards.get(selected)?.style.label;
    const text={loading:'正在加载发型…',ready:label?`已应用${label}`:'',error:'这个发型未能加载，可以重新选择。'}[state]||'';
    feedback.dataset.state=state;
    if(feedback.textContent!==text)feedback.textContent=text;
  }

  return {
    sync(profile){
      if(profile.base!==base)rebuild(profile.base);
      selected=profile.hairStyle;
      for(const {button,style} of cards.values())button.setAttribute('aria-pressed',String(style.id===selected));
      const preset=hair[profile.hair]?.color??0x31251e;
      const value=profile.hairTint??`#${preset.toString(16).padStart(6,'0')}`;
      if(tint.value!==value)tint.value=value;
      reset.disabled=!profile.hairTint;
      renderStatus();
    },
    status(state){
      result=state;
      renderStatus();
    }
  };
}
