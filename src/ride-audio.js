// Local, quiet ride sounds. The caller unlocks audio from a button gesture.
export function createRideAudio() {
  let context, master, motor, motorGain, windGain, filter, cue, cueGain, noiseBuffer;
  let muted = false;
  let lastRide = null;
  let lastPhase = 'idle';

  function silence() {
    if (!context) return;
    const now = context.currentTime;
    for (const gain of [motorGain, windGain, cueGain]) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  async function unlock() {
    try {
      if (!context) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return false;
        context = new Audio();
        master = context.createGain();
        master.gain.value = muted ? 0 : 0.25;
        master.connect(context.destination);

        motor = context.createOscillator();
        motor.type = 'sine';
        motorGain = context.createGain();
        motorGain.gain.value = 0;
        motor.connect(motorGain).connect(master);
        motor.start();

        const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        noiseBuffer = buffer;
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        const wind = context.createBufferSource();
        wind.buffer = buffer;
        wind.loop = true;
        filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.3;
        windGain = context.createGain();
        windGain.gain.value = 0;
        wind.connect(filter).connect(windGain).connect(master);
        wind.start();

        cue = context.createOscillator();
        cue.type = 'sine';
        cueGain = context.createGain();
        cueGain.gain.value = 0;
        cue.connect(cueGain).connect(master);
        cue.start();
      }
      await context.resume();
      return context.state === 'running';
    } catch {
      // Audio is optional: unsupported devices and autoplay denial stay playable.
      try { await context?.close(); } catch {}
      context = undefined;
      return false;
    }
  }

  function signal(phase) {
    const now = context.currentTime;
    cueGain.gain.cancelScheduledValues(now);
    cue.frequency.cancelScheduledValues(now);
    cueGain.gain.setValueAtTime(0, now);
    const notes = phase === 'boarding' ? [440, 440, 660]
      : phase === 'running' ? [523.25, 783.99]
      : phase === 'finished' ? [659.25, 523.25] : [];
    const spacing = phase === 'boarding' ? 1 : 0.17;
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * spacing;
      cue.frequency.setValueAtTime(notes[i], start);
      cueGain.gain.setValueAtTime(0, start);
      cueGain.gain.linearRampToValueAtTime(0.13, start + 0.015);
      cueGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      cueGain.gain.setValueAtTime(0, start + 0.15);
    }
  }

  function update({ rideId = null, phase = 'idle', speed = 0, stage = '' } = {}) {
    if (!context || context.state !== 'running') return;
    try {
      if (rideId !== lastRide || phase !== lastPhase) {
        signal(rideId ? phase : 'idle');
        lastRide = rideId;
        lastPhase = phase;
      }
      const active = Boolean(rideId) && phase === 'running';
      const intensity = Number.isFinite(speed) ? Math.min(1, Math.max(0, speed)) : 0;
      const coaster = ['coaster','drop','chairs','saucer','raft'].includes(rideId);
      const chain = rideId === 'coaster' && stage === 'lift';
      const now = context.currentTime;
      motor.type=chain?'triangle':'sine';
      motor.frequency.setTargetAtTime((rideId === 'carousel' ? 90 : 42) + intensity * 36, now, 0.12);
      filter.frequency.setTargetAtTime(220 + intensity * (coaster ? 2300 : 700), now, 0.12);
      motorGain.gain.setTargetAtTime(active ? (chain?0.055:0.018 + intensity * 0.025) : 0, now, 0.15);
      windGain.gain.setTargetAtTime(active ? (coaster ? 0.015 + intensity * 0.12 : intensity * 0.025) : 0, now, 0.15);
    } catch { /* A device can disappear while playing; rendering must continue. */ }
  }

  function stop() {
    lastRide = null;
    lastPhase = 'idle';
    try { silence(); } catch {}
  }

  function setMuted(value) {
    muted = Boolean(value);
    try { master?.gain.setTargetAtTime(muted ? 0 : 0.25, context.currentTime, 0.03); } catch {}
  }

  function feedback(kind = 'talk') {
    if (!context || context.state !== 'running' || muted) return;
    try {
      const now = context.currentTime, elemental = ['fire', 'water', 'lightning'].includes(kind);
      const source = elemental ? context.createBufferSource() : context.createOscillator();
      const gain = context.createGain(), tone = context.createBiquadFilter();
      const duration = elemental ? (kind === 'lightning' ? .28 : .48) : .22;
      if (elemental) {
        source.buffer = noiseBuffer;
        tone.type = kind === 'water' ? 'bandpass' : 'lowpass'; tone.Q.value = kind === 'water' ? 1.7 : .7;
        tone.frequency.setValueAtTime(kind === 'fire' ? 320 : kind === 'water' ? 1700 : 6500, now);
        tone.frequency.exponentialRampToValueAtTime(kind === 'fire' ? 1700 : 650, now + duration);
      } else {
        source.type = kind === 'damage' ? 'triangle' : 'sine';
        source.frequency.setValueAtTime(kind === 'damage' ? 145 : kind === 'hit' ? 750 : 490, now);
        source.frequency.exponentialRampToValueAtTime(kind === 'damage' ? 65 : kind === 'success' ? 980 : 620, now + duration);
        tone.frequency.value = 3000;
      }
      gain.gain.setValueAtTime(.0001, now);
      gain.gain.exponentialRampToValueAtTime(elemental ? .22 : .12, now + .025);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      source.connect(tone).connect(gain).connect(master);
      source.onended = () => { source.disconnect(); tone.disconnect(); gain.disconnect(); };
      source.start(now); source.stop(now + duration + .015);
    } catch { /* Optional feedback never interrupts a player action. */ }
  }

  return { unlock, update, stop, setMuted, feedback };
}
