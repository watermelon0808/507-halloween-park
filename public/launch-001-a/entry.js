import {readWardrobe, normalizeWardrobe, WARDROBE_STORAGE, WARDROBE_PARTS} from '/src/world-v1/wardrobe.js';
import {fromPreset} from '/public/char001/03-编辑器/character-profile.js';
import {admissionKey} from './game-admission.js';

const $=selector=>document.querySelector(selector);
const roomPattern=/^[a-zA-Z0-9_-]{1,32}$/;
const params=new URL(location.href).searchParams;
const draftKey='twilight.launch.arrival';
const read=(store,key)=>{try{return store.getItem(key);}catch{return null;}};
const put=(store,key,value)=>{try{store.setItem(key,value);return true;}catch{return false;}};
let draft=null;
try{draft=JSON.parse(read(sessionStorage,draftKey));}catch{}
const last=read(localStorage,WARDROBE_STORAGE)?readWardrobe(localStorage):null;
let base=last?.char001?.base || 'male', chosen=null;
const joinRoom=params.get('room');
$('#room').value=roomPattern.test(joinRoom??'')?joinRoom:draft?.room||'CLASS507';
$('#nickname').value=read(sessionStorage,'twilight.launch.nickname')||'游园同学';
$('#resume').hidden=!last;
function selectBase(value){
  base=value;for(const b of document.querySelectorAll('[data-base]'))b.setAttribute('aria-pressed',String(b.dataset.base===base));
}
function showRooms(appearance){
  chosen=normalizeWardrobe(appearance);
  put(sessionStorage,draftKey,JSON.stringify({appearance:chosen,room:$('#room').value}));
  $('#characters').hidden=true;$('#rooms').hidden=false;
  $('#appearance').textContent='入园造型 · '+(chosen.char001 ? (chosen.char001.base==='female'?'女游客':'男游客') : WARDROBE_PARTS.character[chosen.character]||'已保存角色');
  history.replaceState(null,'',location.pathname+location.search+'#room');$('#rooms h1').focus();
}
selectBase(base);
for(const button of document.querySelectorAll('[data-base]'))button.onclick=()=>selectBase(button.dataset.base);
$('#next').onclick=()=>showRooms({character:'char001-'+base,char001:fromPreset(base,0)});
$('#resume').onclick=()=>{if(last)showRooms(last);};
$('#change').onclick=()=>{if(chosen?.char001)selectBase(chosen.char001.base);$('#rooms').hidden=true;$('#characters').hidden=false;history.replaceState(null,'',location.pathname+location.search);$('#next').focus();};
$('#studio').onclick=()=>{
  const url=new URL('/public/char001/03-编辑器/index.html',location.origin);
  url.searchParams.set('arrival','launch');url.searchParams.set('room',$('#room').value);
  const existing=(chosen?.char001||last?.char001);
  url.searchParams.set('profile',JSON.stringify(existing?.base===base?existing:fromPreset(base,0)));
  location.assign(url);
};
document.querySelector('form').onsubmit=event=>{
  event.preventDefault();
  const name=$('#nickname').value.trim(),room=$('#room').value.trim();
  if(!name){$('#nickname').setCustomValidity('请输入昵称');$('#nickname').reportValidity();return;}
  if(!roomPattern.test(room) || !chosen)return;
  if(!put(localStorage,WARDROBE_STORAGE,JSON.stringify(chosen)) || !put(sessionStorage,admissionKey,JSON.stringify({name,room}))){
    $('#entry-status').textContent='请允许此站点使用浏览器存储，然后重试入园。';return;
  }
  put(sessionStorage,'twilight.launch.nickname',name);put(sessionStorage,draftKey,JSON.stringify({appearance:chosen,room}));
  event.currentTarget.querySelector('[type="submit"]').disabled=true;
  const url=new URL('/public/world-v1.html',location.origin);url.searchParams.set('room',room);location.assign(url);
};
$('#nickname').oninput=()=>$('#nickname').setCustomValidity('');
window.addEventListener('pageshow',()=>{document.querySelector('button[type="submit"]').disabled=false;});
if(location.hash==='#room' && draft?.appearance)showRooms(draft.appearance);
