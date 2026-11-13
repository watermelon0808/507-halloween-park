import * as THREE from 'three';

export function createInteractionFeedback({ onCue = () => {} } = {}) {
  const focus = document.createElement('div'); focus.id = 'npc-focus'; focus.hidden = true;
  focus.innerHTML = '<span class="npc-focus-bracket" aria-hidden="true"></span><span class="npc-focus-caption"></span>';
  const caption = focus.lastElementChild, point = new THREE.Vector3(); document.body.append(focus);
  const dialogue = document.getElementById('dialogue'), line = document.getElementById('npc-line');
  dialogue.setAttribute('role', 'dialog'); dialogue.setAttribute('aria-labelledby', 'npc-name');
  line.setAttribute('aria-live', 'polite');
  const badge = document.createElement('span'); badge.className = 'dialogue-state'; badge.textContent = '正在交谈'; dialogue.prepend(badge);
  const hint = document.createElement('small'); hint.className = 'dialogue-hint'; hint.textContent = '选择下方行动；E / 2 结束交谈'; dialogue.append(hint);
  const hit=document.createElement('div');hit.id='hit-confirm';hit.hidden=true;hit.setAttribute('aria-hidden','true');hit.innerHTML='<span>✦</span><small>弱点命中</small>';document.body.append(hit);
  const damage=document.createElement('div');damage.id='damage-feedback';damage.hidden=true;damage.setAttribute('aria-hidden','true');document.body.append(damage);
  let current = null, previousLine = '', blend = 0;
  let hitUntil=0,damageUntil=0;
  function event(message){
    if(message.kind==='hit'){hitUntil=performance.now()+450;hit.hidden=false;hit.style.setProperty('--hit-color',({fire:'#ffc078',water:'#8bd9ef',lightning:'#d3bdff'})[message.element]||'#f1d79e');}
    if(message.kind==='damage'){damageUntil=performance.now()+550;damage.hidden=false;}
  }
  function update(dt, { joined, talking, near, camera, reducedMotion = false }) {
    hit.hidden=!joined||performance.now()>hitUntil;damage.hidden=!joined||performance.now()>damageUntil;
    damage.style.opacity=String(Math.max(0,(damageUntil-performance.now())/550)*.65);
    const active = joined && talking && !dialogue.hidden ? talking : null;
    blend = THREE.MathUtils.damp(blend, active ? 1 : 0, 9, dt);
    document.body.classList.toggle('conversing', Boolean(active));
    if (active !== current) {
      current = active;
      if (active) {
        onCue('talk');
        if (!reducedMotion) dialogue.animate([{ opacity: .3, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 180 });
      }
    }
    if (active && previousLine !== line.textContent) {
      previousLine = line.textContent;
      if (!reducedMotion) line.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 160 });
    }
    const target = active || (near && ['npc', 'ghost'].includes(near.kind) ? near.object : null);
    const object = target?.avatar?.group || target?.group;
    if (!joined || !target || !object?.visible || !dialogue.hidden && !active) { focus.hidden = true; return blend; }
    point.set(0, 1.45, 0); object.localToWorld(point);
    const distance = camera.position.distanceTo(point); point.project(camera);
    focus.hidden = distance > 15 || point.z <= -1 || point.z >= 1 || Math.abs(point.x) > .94 || Math.abs(point.y) > .9;
    if (!focus.hidden) {
      focus.style.left = `${(point.x * .5 + .5) * innerWidth}px`;
      focus.style.top = `${(-point.y * .5 + .5) * innerHeight}px`;
      focus.classList.toggle('talking', Boolean(active));
      caption.textContent = active ? `${target.name} · 交谈中` : `E · ${target.name}`;
    }
    return blend;
  }
  return { update,event, get blend() { return blend; }, dispose() { focus.remove(); badge.remove(); hint.remove();hit.remove();damage.remove(); document.body.classList.remove('conversing'); } };
}
