// Distance cull for the festival decorations. At 120 m a pumpkin is a couple of
// pixels; hiding it costs nothing on screen and measured +29% frame rate at the
// forum camera. Hysteresis keeps a chunk from flapping when the player walks along
// the boundary, and the rule is pure so it can be tested without a scene.
export const SEASONAL_CULL = Object.freeze({hideAt: 130, showAt: 110});

export function shouldHide(distance, wasHidden, {hideAt = SEASONAL_CULL.hideAt, showAt = SEASONAL_CULL.showAt} = {}) {
  if (distance > hideAt) return true;
  if (distance < showAt) return false;
  return !!wasHidden;   // between the two, keep whatever it was: no flicker
}

// Applies the rule to a list of chunks. Each chunk is {object, center} with center in
// world space; returns how many changed.
export function cullSeasonal(chunks, cameraPosition, hiddenState, options = SEASONAL_CULL) {
  let changed = 0;
  for (const chunk of chunks) {
    const dx = chunk.center.x - cameraPosition.x;
    const dy = chunk.center.y - cameraPosition.y;
    const dz = chunk.center.z - cameraPosition.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const was = hiddenState.has(chunk);
    const hide = shouldHide(distance, was, options);
    if (hide === was) continue;
    changed++;
    if (hide) { chunk.object.visible = false; hiddenState.add(chunk); }
    else { chunk.object.visible = true; hiddenState.delete(chunk); }
  }
  return changed;
}
