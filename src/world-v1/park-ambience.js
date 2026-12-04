import {WORLD_V1_DATA} from './terrain-data.js';

const recordings = {
  day: 'park-day-birds',
  night: 'park-night-insects',
  water: 'park-lakeshore',
};
const moonLake = WORLD_V1_DATA.waters.find(water => water.id === 'moon');
const clamp = value => Math.min(1, Math.max(0, value));

function smooth(a, b, value) {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function shoreWeight(position) {
  const {center, radii, surface} = moonLake;
  const relativeRadius = Math.hypot((position.x - center.x) / radii.x, (position.z - center.z) / radii.z);
  const toBank = Math.abs(relativeRadius - 1) * Math.min(radii.x, radii.z);
  return (1 - smooth(3, 49, toBank)) * (1 - smooth(11, 66, position.y - surface));
}

export function createParkAmbience({review = false} = {}) {
  const tracks = new Map(Object.keys(recordings).map(name => [name, {state: 'waiting', target: 0, gain: null}]));
  let context, master, filter, analyser, samples;
  let active = false, muted = false, hidden = globalThis.document?.hidden === true, nextUpdate = 0;

  function write(parameter, value, seconds) {
    const now = context.currentTime;
    parameter.cancelScheduledValues(now);
    parameter.setTargetAtTime(value, now, seconds);
  }

  function refreshMaster() {
    if (master) write(master.gain, active && !muted && !hidden ? .63 : 0, .07);
  }

  // Unlock directly from the Enter button, or from the visitor unmuting sound.
  async function unlock() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return false;
    try {
      if (!context) {
        context = new Audio();
        filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 15000;
        filter.Q.value = .15;
        master = context.createGain();
        master.gain.value = 0;
        filter.connect(master).connect(context.destination);
        if (review) {
          analyser = context.createAnalyser();
          analyser.fftSize = 2048;
          samples = new Float32Array(analyser.fftSize);
          master.connect(analyser);
        }
      }
      await context.resume();
      return context.state === 'running';
    } catch {
      return false;
    }
  }

  async function decodeRecording(file, format) {
    const url = new URL(`../../assets/world-v1/park-ambience/${file}.${format}`, import.meta.url);
    const response = await fetch(url);
    if (!response.ok) throw new Error('Park ambience unavailable');
    return context.decodeAudioData(await response.arrayBuffer());
  }

  async function prepare(name, track) {
    track.state = 'loading';
    const supportsOgg = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"');
    const [first, fallback] = supportsOgg ? ['ogg', 'm4a'] : ['m4a', 'ogg'];
    try {
      const file = recordings[name];
      const buffer = await decodeRecording(file, first).catch(() => decodeRecording(file, fallback));
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      track.gain = context.createGain();
      track.gain.gain.value = 0;
      source.connect(track.gain).connect(filter);
      source.start(0, name === 'day' ? 0 : buffer.duration * .06);
      track.state = 'playing';
      write(track.gain.gain, track.target, .24);
    } catch {
      track.state = 'unavailable';
    }
  }

  function update({position, nightBlend, indoors = false, underwater = false, riding = false}) {
    if (!context || context.state !== 'running') return;
    if (!active) {
      active = true;
      refreshMaster();
    }
    if (muted || hidden || context.currentTime < nextUpdate) return;
    nextUpdate = context.currentTime + .12;
    const mix = clamp(nightBlend);
    const halfTurn = mix * Math.PI / 2;
    const shelter = underwater ? .25 : indoors ? .35 : riding ? .69 : 1;
    const shore = shoreWeight(position);
    const day = mix < .999 ? Math.cos(halfTurn) * (.78 - .18 * shore) : 0;
    const night = mix > .001 ? Math.sin(halfTurn) * (.68 + .13 * shore) : 0;
    const water = shore * (.41 + .15 * Math.sin(halfTurn));
    for (const [name, weight] of Object.entries({day, night, water})) {
      const track = tracks.get(name);
      const value = weight * shelter;
      if (value > .015 && track.state === 'waiting') void prepare(name, track);
      if (track.target === value || (value > 0 && Math.abs(track.target - value) < .004)) continue;
      track.target = value;
      if (track.gain) write(track.gain.gain, value, .23);
    }
    write(filter.frequency, underwater ? 470 : indoors ? 1650 : 15000, .21);
  }

  return {
    unlock, update,
    setMuted(value) { muted = !!value; refreshMaster(); },
    setHidden(value) { hidden = !!value; refreshMaster(); },
    stop() { active = false; refreshMaster(); },
    stats() {
      let rms = null;
      if (analyser) {
        analyser.getFloatTimeDomainData(samples);
        rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
      }
      return {
        context: context?.state ?? 'waiting', muted, hidden, active, rms,
        master: master?.gain.value ?? 0,
        tracks: Object.fromEntries([...tracks].map(([name, track]) => [name, {state: track.state, gain: track.gain?.gain.value ?? 0}])),
      };
    },
  };
}
