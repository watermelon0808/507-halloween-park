import { photo, scenes, play, team, mediaItems, films } from './content.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 680px)');
const two = n => String(n).padStart(2,'0');
const cycle = (n, length) => (n + length) % length;
const node = (tag, content, cls) => {
  const el = document.createElement(tag);
  if (content != null) el.textContent = content;
  if (cls) el.className = cls;
  return el;
};
function changeImage(el, src, alt) {
  if(el.hasAttribute('data-responsive')) el.srcset = src.replace(/\.webp$/, '-640.webp')+' 640w, '+src+' 1600w';
  el.src = src;
  el.alt = alt;
  el.classList.remove('swap');
  requestAnimationFrame(() => el.classList.add('swap'));
}
function selectButton(list, index) {
  [...list.children].forEach((child,i) => child.setAttribute('aria-pressed', String(i === index)));
}

const mast = $('#mast'), menu = $('#menu');
function showMenu(open) {
  mast.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? '关闭导航' : '打开导航');
}
menu.onclick = () => showMenu(menu.getAttribute('aria-expanded') !== 'true');
$$('header a').forEach(a => a.addEventListener('click', () => showMenu(false)));
document.addEventListener('keydown', event => {
  if(event.key === 'Escape' && mast.classList.contains('menu-open')) {showMenu(false);menu.focus()}
});
matchMedia('(max-width: 800px)').addEventListener('change',() => showMenu(false));
const navLinks = $$('#nav a');
const sections = navLinks.map(link => $(link.hash));
let scrollQueued = false;
function updateScroll() {
  scrollQueued = false;
  mast.classList.toggle('solid', scrollY > 30);
  let current = 0;
  sections.forEach((section,i) => {if(section.getBoundingClientRect().top <= innerHeight * .35) current = i});
  navLinks.forEach((a,i) => i === current ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'));
  if (!reduced.matches && !compact.matches && scrollY < innerHeight) {
    $('#hero-picture').style.setProperty('--drift', Math.min(24,scrollY*.04)+'px');
  }
}
addEventListener('scroll',() => {if(!scrollQueued){scrollQueued=true;requestAnimationFrame(updateScroll)}},{passive:true});
updateScroll();
const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
  if(entry.isIntersecting){if(!reduced.matches) entry.target.classList.add('arrived');reveal.unobserve(entry.target)}
}),{threshold:.25});
$$('.chapter .heading,.story-top,.char-copy').forEach(e=>reveal.observe(e));

const mainViews = [
  {key:'hero', mobile:'hero-mobile', title:'月蚀双塔'},
  {key:'lake', mobile:'lake', title:'月蚀湖畔'},
  {key:'street', mobile:'street', title:'暮光大街'}
];
let heroIndex = 0;
function switchHero(step) {
  heroIndex = cycle(heroIndex+step,mainViews.length);
  const item = mainViews[heroIndex];
  $('#hero-source').srcset = photo(item.mobile);
  changeImage($('#hero-img'),photo(item.key), item.title+' · 游戏实景');
  $('#hero-label').textContent = item.title;
  $('#hero-number').textContent = two(heroIndex+1);
  manageBackground();
}
$('#hero-prev').onclick = () => switchHero(-1);
$('#hero-next').onclick = () => switchHero(1);

const sceneList = $('#scene-list');
scenes.forEach((scene, i) => {
  const button = node('button');
  button.append(node('i',two(i+1)),node('span',scene.name));
  button.setAttribute('aria-pressed', String(i===0));
  button.onclick = () => {
    selectButton(sceneList,i);
    changeImage($('#scene-img'),photo(scene.key),scene.name+'实景');
    $('#scene-en').textContent = scene.en;
    $('#scene-title').textContent = scene.name;
    $('#scene-text').textContent = scene.text;
  };
  sceneList.append(button);
});

const playList = $('#play-list');
play.forEach((item,i) => {
  const row = node('article'), btn = node('button',item.name), description = node('p',item.text);
  description.id = 'activity-'+i;
  description.hidden = i!==0;
  btn.setAttribute('aria-controls',description.id);
  btn.setAttribute('aria-expanded',String(i===0));
  btn.onclick = () => {
    for(const [j,other] of [...playList.children].entries()) {
      other.firstElementChild.setAttribute('aria-expanded',String(i===j));
      other.lastElementChild.hidden = i!==j;
    }
    changeImage($('#play-img'), photo(item.key), item.name+'所在园区的实机画面');
  };
  row.append(btn,description);
  playList.append(row);
});

team.forEach(member => {
  const details = node('details'), summary = node('summary');
  summary.append(node('span',member.name),node('span',member.character,'role'));
  summary.setAttribute('aria-label',member.name+'，园内角色'+member.character+'，查看成员资料');
  const detail = node('div',null,'credit-detail');
  if(member.portrait){
    const portrait=node('img');portrait.src=member.portrait;portrait.loading='lazy';portrait.alt=member.name+'的头像';detail.append(portrait);
  }
  const text = node('div');
  text.append(node('p','园内角色 · '+member.character),node('p','职责 · '+(member.role || '待补充')),node('p','分工 · '+(member.work || '待补充')),node('p','个人介绍 · '+(member.bio || '待补充')));
  if(!member.portrait) text.append(node('p','成员头像 · 待补充'));
  detail.append(text);details.append(summary,detail);$('#credits').append(details);
});

let galleryIndex = 0;
const strip = $('#filmstrip'), viewer = $('#viewer');
function setGallery(index) {
  galleryIndex = cycle(index,mediaItems.length);
  const item = mediaItems[galleryIndex], count = two(galleryIndex+1)+' / '+two(mediaItems.length);
  changeImage($('#gallery-img'),photo(item.key),item.name);
  $('#gallery-name').textContent=item.name;$('#gallery-pos').textContent = count;
  selectButton(strip,galleryIndex);
  if(viewer.open) {
    changeImage($('#viewer-img'),photo(item.key),item.name);
    $('#viewer-title').textContent = item.name+' · 游戏实机截图';$('#viewer-count').textContent = count;
  }
}
mediaItems.forEach((item,i) => {
  const btn=node('button'), img=node('img');
  btn.setAttribute('aria-label','查看'+item.name);
  btn.setAttribute('aria-pressed',String(i===0));btn.onclick=()=>setGallery(i);
  img.loading='lazy';img.src=photo(item.key+'-thumb');img.alt='';img.width=320;img.height=180;
  btn.append(img);strip.append(btn);
});
let viewerOwnsFullscreen = false;
$('#open-photo').onclick = () => {
  viewer.showModal();setGallery(galleryIndex);
  if (!document.fullscreenElement && document.fullscreenEnabled) {
    document.documentElement.requestFullscreen().then(() => {
      if(viewer.open) viewerOwnsFullscreen=true; else if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
    }).catch(()=>{});
  }
};
document.addEventListener('fullscreenchange',()=>{
  if(viewerOwnsFullscreen && !document.fullscreenElement){viewerOwnsFullscreen=false;if(viewer.open)viewer.close()}
});
$('#viewer-prev').onclick = () => setGallery(galleryIndex-1);
$('#viewer-next').onclick = () => setGallery(galleryIndex+1);
viewer.addEventListener('keydown',e => {
  if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();setGallery(galleryIndex+(e.key==='ArrowRight'?1:-1))}
});
viewer.addEventListener('close',() => {
  $('#viewer-img').removeAttribute('src');
  if(viewerOwnsFullscreen && document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  viewerOwnsFullscreen=false;
});
function swipe(element, change) {
  let start;
  element.addEventListener('touchstart',e=> {start=[e.changedTouches[0].clientX,e.changedTouches[0].clientY]},{passive:true});
  element.addEventListener('touchend',e=>{
    if(!start)return;
    const [x,y]=start;start=null;const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;
    if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.6) change(dx>0?-1:1);
  },{passive:true});
}
swipe(viewer, step=>setGallery(galleryIndex+step));
$$('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());

const available = spec => Boolean(spec.webm || spec.mp4);
function setSources(video,spec,onFailure) {
  const formats = [['webm','video/webm'],['mp4','video/mp4']].filter(([key,type])=>spec[key] && video.canPlayType(type));
  const fail = () => {if(video.isConnected)onFailure()};
  video.addEventListener('error',fail,{once:true});
  if(!formats.length){queueMicrotask(fail);return}
  let failed=0;
  formats.forEach(([key,type])=>{
    const source=node('source');source.type=type;source.src=spec[key];
    source.addEventListener('error',()=> {if(++failed===formats.length)fail()},{once:true});
    video.append(source);
  });
}
function releaseVideo(video) {
  if(!video)return;
  video.pause();video.remove();video.removeAttribute('src');video.replaceChildren();video.load();
}
let bg = null, bgButton = null, heroVisible = true, manualPause = false, bgFailed = false, leaving = false;
function unloadBackground(){releaseVideo(bg);bg=null;bgButton?.remove();bgButton=null}
function manageBackground(){
  if(!available(films.background) || !heroVisible || heroIndex!==0 || document.hidden || leaving || bgFailed || compact.matches || reduced.matches || navigator.connection?.saveData){
    unloadBackground();return;
  }
  if(bg)return;
  const v = node('video',null,'hero-video-el');bg=v;v.muted=true;v.defaultMuted=true;v.loop=true;v.playsInline=true;v.preload='none';v.poster=films.background.poster||photo('hero');v.setAttribute('aria-hidden','true');
  $('#hero-video').append(v);
  const button=node('button',manualPause?'播放动态背景':'暂停动态背景','video-toggle');bgButton=button;$('#top').append(button);
  const start = () => v.play().catch(()=>{if(bg===v){manualPause=true;button.textContent='播放动态背景'}});
  button.onclick = () => {manualPause=!manualPause;if(manualPause)v.pause();else start();button.textContent=manualPause?'播放动态背景':'暂停动态背景'};
  setSources(v,films.background,()=>{bgFailed=true;unloadBackground()});
  if(!manualPause)start();
}
new IntersectionObserver(([entry])=>{heroVisible=entry.isIntersecting;manageBackground()}).observe($('#top'));
document.addEventListener('visibilitychange',manageBackground);
compact.addEventListener('change',manageBackground);reduced.addEventListener('change',manageBackground);

const trailerDialog=$('#trailer-dialog');
if(available(films.trailer)){
  const availability=$('#film-availability');availability.disabled=false;availability.querySelector('span').textContent='播放正式预告片';
  const openFilm=()=> {
    if(trailerDialog.open)return;
    trailerDialog.showModal();$('#film-status').textContent='';
    const v=node('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.poster=films.trailer.poster||photo('night');
    $('#trailer-host').append(v);
    setSources(v,films.trailer,()=>{releaseVideo(v);$('#film-status').textContent='预告片暂时无法加载。关闭后可继续浏览实机截图。'});
    v.play().catch(()=>{});
  };
  availability.onclick=openFilm;
  $$('[data-trailer-link]').forEach(link=>{link.onclick=e=>{e.preventDefault();openFilm()}});
}
trailerDialog.addEventListener('close',()=>releaseVideo($('#trailer-host video')));

$$('[data-enter]').forEach(link=>link.addEventListener('click', e=>{
  if(e.defaultPrevented || e.button!==0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)return;
  e.preventDefault();if(leaving)return;
  leaving=true;manageBackground();
  if(reduced.matches){location.assign(link.href);return}
  document.body.classList.add('entering');
  setTimeout(()=>location.assign(link.href),220);
}));
addEventListener('pagehide',()=>{leaving=true;unloadBackground();if(trailerDialog.open)trailerDialog.close();releaseVideo($('#trailer-host video'))});
addEventListener('pageshow',()=>{leaving=false;document.body.classList.remove('entering');manageBackground()});

