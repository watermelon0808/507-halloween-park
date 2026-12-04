export const admissionKey = 'twilight.launch.admission';

// This record belongs to the tab. The room-selection draft is not a submitted ticket.
export function admissionFor(room) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(admissionKey));
    if (saved?.room === room && typeof saved.name === 'string' && saved.name.trim()) {
      return saved;
    }
    // Upgrade a tab that submitted the previous website form before this fix.
    const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    const from = document.referrer && new URL(document.referrer);
    if (saved || !reload || from?.origin !== location.origin || from.pathname !== '/enter') return null;
    const draft = JSON.parse(sessionStorage.getItem('twilight.launch.arrival'));
    const name = sessionStorage.getItem('twilight.launch.nickname');
    if (draft?.room === room && name?.trim()) {
      const ticket = {name, room};
      sessionStorage.setItem(admissionKey, JSON.stringify(ticket));
      return ticket;
    }
  } catch { /* Storage can be disabled or an old entry may be malformed. */ }
  return null;
}

export function chooseRoomUrl(room) {
  const url = new URL('/enter', location.origin);
  url.searchParams.set('room', room);
  return url;
}

// Runs inside the candidate game only. The game still owns preload, join, retry and reconnect.
export async function enterWhenReady(boot, isReady, unlockAudio) {
  const loading = document.querySelector('#loading');
  const button = document.querySelector('#enter');
  const room = new URL(location.href).searchParams.get('room') || 'CLASS507';
  const ticket = admissionFor(room);
  if (!ticket) {
    location.replace(chooseRoomUrl(room));
    return;
  }
  const gestures = new AbortController();
  function onGesture(event) {
    if (!event.isTrusted || !isReady()) return;
    gestures.abort();
    unlockAudio();
  }
  for (const type of ['pointerdown', 'pointerup', 'keydown']) {
    window.addEventListener(type, onGesture, {capture: true, signal: gestures.signal});
  }
  await boot();
  // Startup errors also enable this button, with a native page-reload handler.
  if (isReady() && button.textContent === '进入乐园') {
    document.querySelector('#player-name').value = ticket.name;
    button.click();
  }
  loading.removeAttribute('data-preparing');
}
