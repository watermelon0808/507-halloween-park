import {readProfile,stagingStorage} from '/public/char001/03-编辑器/character-profile.js';

// The editor owns the profile and saves it through its existing control.
// Only the destination changes when the studio was opened from the website.
const enter=document.querySelector('#enter');
const studioParams=new URL(location.href).searchParams;
const fromWebsite=studioParams.get('arrival')==='launch';
if(fromWebsite)enter.textContent='选择入园房间';
document.addEventListener('click',event=>{
  if(!enter.contains(event.target))return;
  event.preventDefault();event.stopImmediatePropagation();
  const status=document.querySelector('#editor-status');
  const room=studioParams.get('room') || 'CLASS507';
  try{
    document.querySelector('#save').click();
    if(!localStorage.getItem(stagingStorage)||status.textContent!=='造型已保存。')throw Error();
    const profile=readProfile(localStorage);
    if(!fromWebsite){
      const game=new URL('/public/world-v1.html',location.origin);
      game.searchParams.set('room',room);
      game.searchParams.set('appearance',JSON.stringify(profile));
      location.assign(game);return;
    }
    sessionStorage.setItem('twilight.launch.arrival',JSON.stringify({room,appearance:{character:'char001-'+profile.base,char001:profile}}));
  }catch{status.textContent='请允许此站点使用浏览器存储，然后再选择房间。';return;}
  const next=new URL('/enter',location.origin);next.hash='room';location.assign(next);
},true);
