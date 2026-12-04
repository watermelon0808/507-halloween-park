import {admissionFor, chooseRoomUrl} from './game-admission.js';

const room = new URL(location.href).searchParams.get('room') || 'CLASS507';
const back = document.querySelector('#arrival-back');
const selection = chooseRoomUrl(room);
back.href = selection;
back.hash = 'room';
if (!admissionFor(room)) {
  location.replace(selection);
} else {
  try {
    await import('/src/world-v1/launch-site-client.js');
  } catch (error) {
    console.error('Game startup failed', error);
    const retry = document.querySelector('#enter');
    document.querySelector('#loading').removeAttribute('data-preparing');
    document.querySelector('#load-text').textContent = '乐园暂时未能加载。';
    retry.textContent = '重新加载';
    retry.onclick = () => location.reload();
    retry.disabled = false;
  }
}
