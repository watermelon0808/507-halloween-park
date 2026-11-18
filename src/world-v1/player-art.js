import { createSkeleton, createFirstPersonHands } from '../avatar.js';
import { createBroomView } from '../broom-view.js';
import { loadSkeletonArt } from '../skeleton-art.js';
import { loadBroomArt } from '../broom-model.js';

// Classroom fallback: use the existing authored rigid skeleton and its matching
// hands/broom. The Harry candidate stays on disk but is not downloaded or posed.
export async function loadPlayerArt({ renderer } = {}) {
  await Promise.all([loadSkeletonArt({ renderer }), loadBroomArt({ renderer })]);
  const prototype = createSkeleton();
  prototype.group.name = 'classroom-skeleton-player-prototype';
  return {
    create: options => createSkeleton(options),
    createFirstPerson(camera) {
      const hands = createFirstPersonHands(camera);
      const broomView = createBroomView(camera);
      const disposeHands = hands.dispose;
      hands.broomView = broomView;
      hands.dispose = () => { broomView.dispose(); disposeHands(); };
      return hands;
    },
    prototype: prototype.group,
    diagnostics: { character: 'Skeleton', broom: 'Blender classroom broom', revision: 'classroom-stable-skeleton', fullAndFirstPersonMatched: true },
  };
}
