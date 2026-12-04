// Coordinates are in each original ride's attachment frame, before park placement.
const smooth = (lo, hi, value) => {
  const t = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

export function westRideFixturePosition(id, position) {
  const [x, y, z] = position;
  switch (id) {
    case 'carousel':
    case 'ride-carousel': {
      const eave = smooth(3.95, 5.05, y);
      const radial = 1 + 0.14979133722595406 * eave * smooth(4.95, 6.65, Math.hypot(x, z));
      return [x * radial, y + 0.145 * Math.max(0, y - 0.8872093) * eave, z * radial];
    }
    case 'pirate':
    case 'ride-pirate': {
      const bow = Math.max(0, Math.abs(x) - 3.05);
      return [x + Math.sign(x) * 0.22849964409890305 * bow * bow, y, z];
    }
    case 'drop':
    case 'ride-drop':
      return [x, y + 0.16 * Math.max(0, y - 4.0625), z];
    default:
      return position;
  }
}

