// The vehicle clip and its exported seat transforms share one authored clock.
export function getRideClipElapsed(def, elapsed) {
  const knots = def?.playback?.knots;
  if (!knots?.length) return elapsed;
  if (elapsed <= knots[0][0]) return knots[0][1];
  if (elapsed >= knots.at(-1)[0]) return knots.at(-1)[1];
  let low = 0, high = knots.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (knots[mid][0] <= elapsed) low = mid;
    else high = mid;
  }
  const [start, from] = knots[low], [end, to] = knots[high];
  return from + (to - from) * (elapsed - start) / (end - start);
}

function easedRotation(ride, duration, ramp) {
  const steps = Math.round(ramp * 20);
  const start = Array.from({length:steps + 1}, (_, step) => {
    const progress = step / steps;
    const distance = ramp * progress ** 3 * (1 - progress / 2);
    return [ramp * progress, ride.duration * distance / (duration - ramp)];
  });
  const knots = [...start,...start.map(([time,clip])=>[duration-time,ride.duration-clip]).reverse()];
  return {...ride,duration,playback:{knots}};
}

function pirateSwings(ride) {
  // In this authored span the pivot moves continuously between opposite peaks.
  // Its angle is monotone, so the clip and every seat can follow a smaller arc.
  const span = ride.seats[0].samples
    .filter(frame => frame.time >= ride.duration * 5 / 12 && frame.time <= ride.duration * 7 / 12)
    .map(frame => ({time:frame.time,angle:Math.atan2(frame.up.x,frame.up.y)}));
  const clipForAngle = angle => {
    let low = 0, high = span.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (span[mid].angle >= angle) low = mid;
      else high = mid;
    }
    const a = span[low], b = span[high];
    return a.time + (b.time - a.time) * (a.angle - angle) / (a.angle - b.angle);
  };
  // Shorter intervals between the larger peaks raise the speed through the
  // bottom of the arc. At each high point the cosine ramp reaches zero speed.
  const peaks = [[3.4,.16],[4.2,-.31],[3.9,.49],[3.7,-.64],[3.4,.76],[3.25,-.82],
    [3.15,.83],[3.25,-.80],[3.45,.70],[3.65,-.55],[3.85,.37],[3.9,-.18],[2.6,0]];
  const knots = [[0,clipForAngle(0)]];
  let duration = 0, previous = 0;
  for (const [seconds, angle] of peaks) {
    const steps = Math.round(seconds * 20);
    for (let step = 1; step <= steps; step++) {
      const progress = (1 - Math.cos(Math.PI * step / steps)) / 2;
      knots.push([duration + seconds * step / steps, clipForAngle(previous + (angle - previous) * progress)]);
    }
    duration += seconds;
    previous = angle;
  }
  return {...ride,duration,playback:{knots}};
}

export function withMainParkRidePlayback(id, ride) {
  if (id === 'ferris') return easedRotation(ride,33,3.5);
  if (id === 'carousel') return easedRotation(ride,28,2.8);
  if (id === 'pirate') return pirateSwings(ride);
  return ride;
}
