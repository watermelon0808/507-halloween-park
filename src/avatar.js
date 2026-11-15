import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TICKET_NPCS } from './ride-state.js';
import { createBroomModel } from './broom-model.js';
import { registerSkeletonArt, updateSkeletonHands } from './skeleton-art.js';
import { getActionPose, getActionState, isActionBusy, RIDE_HAND_TARGETS } from './action-rules.js';

// One shared set of rigid parts serves all classroom avatars. Feet are y = 0;
// the character faces -Z and is just under two metres tall.
const boneMaterial = new THREE.MeshStandardMaterial({ color: 0xddd7bd, roughness: 0.83 });
const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x202a2d, roughness: 0.74 });
const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xa88c4b, roughness: 0.55, metalness: 0.48 });
const socketMaterial = new THREE.MeshStandardMaterial({ color: 0x171e22, roughness: 1 });
const accentMaterials = new Map();
const pieces = new Map();

function transformed(geometry, x = 0, y = 0, z = 0, rotation = null, scale = null) {
  if (scale) geometry.scale(...scale);
  if (rotation) {
    geometry.rotateX(rotation[0]);
    geometry.rotateY(rotation[1]);
    geometry.rotateZ(rotation[2]);
  }
  geometry.translate(x, y, z);
  return geometry;
}

function box(w, h, d, x = 0, y = 0, z = 0) {
  return transformed(new THREE.BoxGeometry(w, h, d), x, y, z);
}

function sphere(radius, x = 0, y = 0, z = 0, scale = [1, 1, 1]) {
  return transformed(new THREE.SphereGeometry(radius, 10, 7), x, y, z, null, scale);
}

function cylinder(radius, length, x = 0, y = 0, z = 0) {
  return transformed(new THREE.CylinderGeometry(radius, radius * 0.9, length, 7), x, y, z);
}

function joined(name, geometries) {
  const geometry = mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g));
  geometry.computeBoundingSphere();
  geometries.forEach(g => g.dispose());
  pieces.set(name, geometry);
  return geometry;
}

function partGeometry(name, make) {
  return pieces.get(name) || joined(name, make());
}

function mesh(geometry, material, parent) {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = true;
  parent.add(result);
  return result;
}

function accentFor(color) {
  const key = new THREE.Color(color).getHex();
  if (!accentMaterials.has(key)) {
    accentMaterials.set(key, {
      cloth: new THREE.MeshStandardMaterial({ color: key, roughness: 0.86 }),
      eye: new THREE.MeshStandardMaterial({ color: key, emissive: key, emissiveIntensity: 1.15, roughness: 0.4 }),
    });
  }
  return accentMaterials.get(key);
}

function limb(parent, side, leg = false) {
  const upperLength = leg ? 0.45 : 0.29;
  const lowerLength = leg ? 0.4425 : 0.27;
  const radius = leg ? 0.037 : 0.027;
  const upper = new THREE.Group();
  upper.name = `skeleton-${side < 0 ? 'left' : 'right'}-${leg ? 'thigh' : 'upper-arm'}`;
  upper.position.set(side * (leg ? 0.115 : 0.255), leg ? 0.94 : 1.445, 0);
  parent.add(upper);
  mesh(partGeometry(leg ? 'thigh' : 'upperArm', () => [
    cylinder(radius, upperLength - 0.065, 0, -upperLength / 2, 0),
    sphere(radius * 1.42),
    sphere(radius * 1.28, 0, -upperLength, 0),
  ]), boneMaterial, upper);

  const lower = new THREE.Group();
  lower.name = `skeleton-${side < 0 ? 'left' : 'right'}-${leg ? 'shin' : 'forearm'}`;
  lower.position.y = -upperLength;
  upper.add(lower);
  mesh(partGeometry(leg ? 'shin' : 'forearm', () => [
    cylinder(radius * 0.73, lowerLength - 0.055, -radius * 0.55, -lowerLength / 2, 0),
    cylinder(radius * 0.65, lowerLength - 0.055, radius * 0.55, -lowerLength / 2, 0.008),
    sphere(radius * 1.1, 0, -lowerLength, 0),
    ...(leg ? [] : [box(0.075, 0.083, 0.037, 0, -lowerLength - 0.035, -0.005)]),
  ]), boneMaterial, lower);

  if (leg) {
    mesh(partGeometry('boot', () => [
      box(0.13, 0.125, 0.22, 0, -lowerLength + 0.015, -0.045),
      cylinder(0.065, 0.15, 0, -lowerLength + 0.1, 0),
    ]), darkMaterial, lower);
    mesh(partGeometry('bootTrim', () => [box(0.136, 0.025, 0.135, 0, -lowerLength + 0.16, 0)]), goldMaterial, lower);
  }
  const hand = leg ? null : new THREE.Object3D();
  if (hand) {
    hand.name = `skeleton-${side < 0 ? 'left' : 'right'}-hand-socket`;
    hand.position.set(0, -lowerLength - .035, -.005); hand.visible = false; lower.add(hand);
  }
  return { upper, lower, upperLength, lowerLength, hand };
}

function armSolver() {
  const down = new THREE.Vector3(0, -1, 0), target = new THREE.Vector3(), direction = new THREE.Vector3(), pole = new THREE.Vector3();
  const elbow = new THREE.Vector3(), lowerDirection = new THREE.Vector3();
  const upperRotation = new THREE.Quaternion(), lowerRotation = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  return (arm, point, side, weight) => {
    target.copy(point); direction.copy(target).sub(arm.upper.position);
    const length = THREE.MathUtils.clamp(direction.length(), .02, arm.upperLength + arm.lowerLength + .034);
    direction.normalize();
    const forearm = arm.lowerLength + .035;
    const projection = (arm.upperLength ** 2 + length ** 2 - forearm ** 2) / (2 * length);
    const bend = Math.sqrt(Math.max(0, arm.upperLength ** 2 - projection ** 2));
    pole.set(side, 0, 0).addScaledVector(direction, -side * direction.x).normalize();
    elbow.copy(arm.upper.position).addScaledVector(direction, projection).addScaledVector(pole, bend);
    upperRotation.setFromUnitVectors(down, lowerDirection.copy(elbow).sub(arm.upper.position).normalize());
    arm.upper.quaternion.slerp(upperRotation, weight);
    elbow.copy(down).multiplyScalar(arm.upperLength).applyQuaternion(arm.upper.quaternion).add(arm.upper.position);
    inverse.copy(arm.upper.quaternion).invert();
    lowerDirection.copy(target).sub(elbow).normalize().applyQuaternion(inverse);
    lowerRotation.setFromUnitVectors(down, lowerDirection);
    arm.lower.quaternion.slerp(lowerRotation, weight);
  };
}

// The authored finger loop closes around local X. Roll the wrist around its
// bone axis to match the actual shaft, then align the loop rather than merely
// touching the palm socket to the prop. The palm socket itself never moves.
function heldHandSolver(solve){
  const inverse=new THREE.Quaternion(),roll=new THREE.Quaternion(),axis=new THREE.Vector3(),point=new THREE.Vector3(),actual=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  function orient(arm,direction,weight){
    arm.lower.getWorldQuaternion(inverse).invert();axis.copy(direction).applyQuaternion(inverse);if(axis.x*axis.x+axis.z*axis.z<1e-8)return;
    let angle=Math.atan2(-axis.z,axis.x);if(angle>Math.PI/2)angle-=Math.PI;if(angle<-Math.PI/2)angle+=Math.PI;
    arm.lower.quaternion.multiply(roll.setFromAxisAngle(up,angle*weight));
  }
  return(arm,target,side,weight,space,direction)=>{
    solve(arm,target,side,weight);if(!direction||weight<.001)return;
    orient(arm,direction,weight);
    actual.set(0,-arm.lowerLength-.035,-.025);arm.lower.localToWorld(actual);space.worldToLocal(actual);
    point.copy(target).addScaledVector(actual.sub(target),-weight);
    solve(arm,point,side,weight);orient(arm,direction,weight);
  };
}

// Network actions may first arrive partway through their absolute pose. Blend
// only semantic transitions from the joints actually shown, never the action
// clock: projectiles, contact and cooldowns keep their existing release times.
function armPoseTransition(left, right) {
  const nodes = [left.upper, left.lower, right.upper, right.lower];
  const shown = nodes.map(node => node.quaternion.clone());
  const targets = shown.map(q => q.clone());
  const duration = .12, result = { visible: false, left: 0, right: 0 };
  let seen = false, displayed = false, requested = false, previousKey = '', previousTime = null, elapsed = duration, transitioning = false;
  let fromLeft = 0, fromRight = 0;
  return {
    capture() { if (displayed) nodes.forEach((node, i) => shown[i].copy(node.quaternion)); },
    hide() { displayed = requested = result.visible = transitioning = false; },
    apply(dt, time, key, visible, leftGrip, rightGrip) {
      if (!visible && !displayed && seen) { result.visible = false; return result; }
      const delta = Number.isFinite(dt) ? Math.max(0, Math.min(dt, .1)) : 0;
      if (!seen) {
        seen = true; previousKey = key; requested = visible;
      } else if (key !== previousKey || visible !== requested || Number.isFinite(time) && time < previousTime) {
        fromLeft = result.left; fromRight = result.right; elapsed = 0; transitioning = true;
        previousKey = key; requested = visible;
      }
      previousTime = Number.isFinite(time) ? time : previousTime;
      elapsed = Math.min(duration, elapsed + delta);
      const progress = elapsed / duration, weight = progress * progress * (3 - 2 * progress);
      let joined = true;
      nodes.forEach((node, i) => {
        if (transitioning) {
          targets[i].copy(node.quaternion);
          // A moving absolute target plus a fixed-from easing curve can move
          // 45 degrees in one frame. Bound the actual displayed joint instead.
          node.quaternion.copy(shown[i]).rotateTowards(targets[i], 8 * delta);
          if (node.quaternion.angleTo(targets[i]) > 1e-7) joined = false;
        }
        shown[i].copy(node.quaternion);
      });
      // Cover the entry envelope, then join without a deadline residual snap.
      // Ordinary gait is unfiltered again as soon as the finite join completes.
      if (elapsed >= duration && joined) transitioning = false;
      result.left = elapsed < duration ? THREE.MathUtils.lerp(fromLeft, leftGrip, weight) : leftGrip;
      result.right = elapsed < duration ? THREE.MathUtils.lerp(fromRight, rightGrip, weight) : rightGrip;
      displayed = result.visible = visible || transitioning;
      return result;
    },
  };
}

function armPoseKey(action, time, mode, broom, seated, handTargets, wave, conversing = false) {
  const active = isActionBusy(action, time) ? `${action.kind}:${action.id ?? action.startAt}` : 'idle';
  // Mark entry into an IK role; animated/new target vectors do not restart it.
  return `${active}|${mode}|${!!broom}|${!!seated}|${!!handTargets?.left}|${!!handTargets?.right}|${!!wave}|${!!conversing}`;
}

export function createSkeleton({ accent = 0xf39c55, npc = false, authoredArt = true } = {}) {
  const group = new THREE.Group();
  group.name = npc ? 'skeleton-npc' : 'skeleton-player';
  group.userData.characterType = 'skeleton-soldier';
  group.userData.eyeHeight = 1.76;
  const flightRig = new THREE.Group();
  flightRig.name = 'skeleton-flight-rig';
  group.add(flightRig);
  const posture = new THREE.Group();
  posture.name = 'skeleton-hip-pivot';
  posture.position.y = 0.95;
  flightRig.add(posture);
  const body = new THREE.Group();
  body.name = 'skeleton-body';
  body.position.y = -0.95;
  posture.add(body);
  const broomModel = createBroomModel();
  broomModel.position.y = 0.95;
  broomModel.visible = false;
  flightRig.add(broomModel);
  const colors = accentFor(accent);

  mesh(partGeometry('torso', () => {
    const ribs = [];
    for (let i = 0; i < 5; i++) {
      const radius = 0.175 - Math.abs(i - 2) * 0.014;
      ribs.push(transformed(new THREE.TorusGeometry(radius, 0.017, 5, 14), 0, 1.235 + i * 0.052, 0,
        [Math.PI / 2, 0, 0], [1, 0.72, 1]));
    }
    return [
      ...ribs,
      cylinder(0.035, 0.43, 0, 1.25, 0.055),
      box(0.037, 0.235, 0.033, 0, 1.34, -0.135),
      box(0.32, 0.03, 0.045, 0, 1.49, 0),
      box(0.24, 0.07, 0.14, 0, 0.99, 0),
      sphere(0.095, -0.09, 0.99, 0.025, [0.8, 0.7, 0.7]),
      sphere(0.095, 0.09, 0.99, 0.025, [0.8, 0.7, 0.7]),
      cylinder(0.036, 0.13, 0, 1.545, 0),
    ];
  }), boneMaterial, body);

  mesh(partGeometry('armor', () => [
    sphere(0.112, -0.26, 1.475, 0.008, [1.1, 0.55, 1.2]),
    sphere(0.112, 0.26, 1.475, 0.008, [1.1, 0.55, 1.2]),
    box(0.27, 0.054, 0.16, 0, 1.04, 0),
  ]), darkMaterial, body);
  mesh(partGeometry('buckle', () => [box(0.055, 0.057, 0.022, 0, 1.04, -0.092)]), goldMaterial, body);

  mesh(partGeometry('scarf', () => [
    transformed(new THREE.TorusGeometry(0.089, 0.032, 5, 12), 0, 1.54, 0, [Math.PI / 2, 0, 0]),
    box(0.115, 0.19, 0.027, 0.07, 1.43, -0.155),
  ]), colors.cloth, body);

  const head = new THREE.Group();
  head.name = 'skeleton-head';
  head.position.y = 1.745;
  body.add(head);
  mesh(partGeometry('skull', () => [
    sphere(0.197, 0, 0.034, 0, [1, 1.04, 0.85]),
    box(0.24, 0.075, 0.13, 0, -0.112, -0.015),
    sphere(0.057, -0.13, -0.045, -0.1, [1, 0.9, 0.7]),
    sphere(0.057, 0.13, -0.045, -0.1, [1, 0.9, 0.7]),
    ...Array.from({ length: 5 }, (_, i) => box(0.026, 0.046, 0.033, (i - 2) * 0.036, -0.092, -0.13)),
  ]), boneMaterial, head);
  mesh(partGeometry('sockets', () => [
    sphere(0.066, -0.08, 0.035, -0.148, [1, 0.94, 0.45]),
    sphere(0.066, 0.08, 0.035, -0.148, [1, 0.94, 0.45]),
    transformed(new THREE.ConeGeometry(0.029, 0.052, 3), 0, -0.035, -0.172, [Math.PI, 0, 0]),
    box(0.19, 0.018, 0.02, 0, -0.123, -0.087),
  ]), socketMaterial, head);
  const eyes = mesh(partGeometry('eyes', () => [
    sphere(0.022, -0.08, 0.033, -0.18, [1, 1.05, 0.5]),
    sphere(0.022, 0.08, 0.033, -0.18, [1, 1.05, 0.5]),
  ]), colors.eye, head);

  const leftArm = limb(body, -1);
  const rightArm = limb(body, 1);
  const leftLeg = limb(body, -1, true);
  const rightLeg = limb(body, 1, true);
  let phase = 0;
  let motion = 0;
  let sit = 0;
  let greeting = 0;
  let flight = 0;
  let flightMotion = 0;
  let bank = 0;
  let swimBlend = 0;
  let swimPhase = 0, swimEffort = .35, swimPitch = -.18;
  let gaitRate = 7.2;
  let conversation = 0;
  let gripLeft=0,gripRight=0;
  let shownGripLeft=0,shownGripRight=0;
  const target = new THREE.Vector3(), solveArm = armSolver();
  const solveHeld=heldHandSolver(solveArm),shaftDirection=new THREE.Vector3();
  const leftGrip = broomModel.getObjectByName('broom-grip-left');
  const rightGrip = broomModel.getObjectByName('broom-grip-right');
  let armTransition;

  function grip(arm, marker, side) {
    marker.getWorldPosition(target);
    body.worldToLocal(target);
    broomModel.getWorldDirection(shaftDirection);solveHeld(arm,target,side,flight,body,shaftDirection);
  }

  function update(dt, { moving = false, running = false, seated = false, wave = false, conversing = false, time = 0, broom = false, flightMoving = false, flightBank = 0, action = null, handTargets = null, handGrip = null, gripAxis = null, mode = 'walk' } = {}) {
    armTransition?.capture();
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const blend = 1 - Math.exp(-Math.min(delta, 0.1) * 12);
    conversation = THREE.MathUtils.lerp(conversation, conversing && !seated ? 1 : 0, blend);
    const pose = getActionPose(action, time), transfer = pose.ride, broomAction = isActionBusy(action, time) && action.kind.startsWith('broom-');
    const riding = Boolean((broom || broomAction) && !seated && !transfer);
    flight = seated || transfer ? 0 : broomAction ? pose.mount : THREE.MathUtils.lerp(flight, riding ? 1 : 0, blend);
    flightMotion = THREE.MathUtils.lerp(flightMotion, riding && flightMoving ? 1 : 0, blend);
    bank = THREE.MathUtils.lerp(bank, riding && Number.isFinite(flightBank) ? THREE.MathUtils.clamp(flightBank, -1, 1) : 0, blend);
    const lean = flight * (0.55 + flightMotion * 0.13);
    flightRig.position.y = Math.sin(time * 2.3) * 0.018 * flight;
    flightRig.rotation.set(-0.035 * flightMotion * flight, 0, bank * 0.14 * flight);
    posture.rotation.x = -lean;
    broomModel.visible = riding || flight > 0.035;
    const summon = broomAction ? THREE.MathUtils.smoothstep((time - action.startAt) / .45, 0, 1) : 1;
    broomModel.scale.setScalar(action?.kind === 'broom-takeoff' && broomAction ? Math.max(.001, summon) : action?.kind === 'broom-land' && broomAction ? Math.max(.001, pose.mount) : 1);
    const swimming = !seated && !transfer && ['swim', 'dive'].includes(mode);
    swimBlend = THREE.MathUtils.lerp(swimBlend, swimming ? 1 : 0, blend);
    swimEffort = THREE.MathUtils.lerp(swimEffort, moving ? 1 : .35, blend);
    if (swimming) swimPitch = THREE.MathUtils.lerp(swimPitch, mode === 'dive' ? -.48 : -.18, blend);
    swimPhase += delta * (1.2 + swimEffort * 3.3);
    motion = THREE.MathUtils.lerp(motion, moving && !seated && !riding && !swimming && !transfer ? 1 : 0, blend);
    sit = transfer ? transfer.seatBlend : THREE.MathUtils.lerp(sit, seated ? 1 : 0, blend);
    greeting = THREE.MathUtils.lerp(greeting, wave && !seated && !riding && !transfer ? 1 : 0, blend);
    gaitRate = THREE.MathUtils.lerp(gaitRate, running ? 11 : 7.2, blend);
    phase += delta * gaitRate * motion;
    const gaitScale = pose.jump?.gaitScale ?? 1;
    const stride = Math.sin(phase) * motion * (running ? 0.75 : 0.5) * gaitScale;
    body.position.y = -0.95 + (Math.sin(phase * 2) * 0.022 * motion + Math.sin(time * 2) * 0.005 * (1 - motion)) * gaitScale;
    body.rotation.x = -0.075 * motion * (running ? 1 : 0.4);
    head.rotation.set(lean * 0.82, Math.sin(time * 0.72) * 0.065 * (1 - motion) * (1 - flight), Math.sin(time * 0.95) * 0.025 * (1 - motion) * (1 - flight));
    head.rotation.x += conversation * (.025 + Math.sin(time * 2.8) * .045);

    leftLeg.upper.rotation.x = THREE.MathUtils.lerp(stride, Math.PI / 2, sit);
    rightLeg.upper.rotation.x = THREE.MathUtils.lerp(-stride, Math.PI / 2, sit);
    leftLeg.lower.rotation.x = THREE.MathUtils.lerp(-Math.max(0, -stride) * 1.3, -Math.PI / 2, sit);
    rightLeg.lower.rotation.x = THREE.MathUtils.lerp(-Math.max(0, stride) * 1.3, -Math.PI / 2, sit);
    leftArm.upper.rotation.x = THREE.MathUtils.lerp(-stride * 0.75, 0.55, sit);
    rightArm.upper.rotation.x = THREE.MathUtils.lerp(stride * 0.75, 0.55, sit) * (1 - greeting);
    leftArm.upper.rotation.z = -0.055;
    rightArm.upper.rotation.z = 0.055 + greeting * 2.45;
    leftArm.lower.rotation.x = -0.13 - motion * 0.15;
    rightArm.lower.rotation.x = -0.13 - motion * 0.15 - greeting * (0.45 + Math.sin(time * 8) * 0.35);
    rightArm.lower.rotation.z = Math.sin(time * 9) * 0.19 * greeting;
    leftArm.upper.rotation.y = rightArm.upper.rotation.y = 0;
    leftArm.lower.rotation.y = leftArm.lower.rotation.z = rightArm.lower.rotation.y = 0;
    rightArm.upper.rotation.x -= conversation * (.34 + Math.sin(time * 2.1) * .07);
    rightArm.upper.rotation.z += conversation * .25;
    rightArm.lower.rotation.x -= conversation * (.75 + Math.sin(time * 2.1 + .8) * .13);
    leftLeg.upper.rotation.set(THREE.MathUtils.lerp(leftLeg.upper.rotation.x, lean + 0.94, flight), -0.08 * flight, -0.18 * flight);
    rightLeg.upper.rotation.set(THREE.MathUtils.lerp(rightLeg.upper.rotation.x, lean + 0.98, flight), 0.08 * flight, 0.18 * flight);
    leftLeg.lower.rotation.x = THREE.MathUtils.lerp(leftLeg.lower.rotation.x, -0.94, flight);
    rightLeg.lower.rotation.x = THREE.MathUtils.lerp(rightLeg.lower.rotation.x, -0.98, flight);
    if (flight > 0.0001) { grip(leftArm, leftGrip, -1); grip(rightArm, rightGrip, 1); }
    if (swimBlend > .001) {
      const stroke = swimPhase, strength = swimEffort;
      posture.rotation.x = THREE.MathUtils.lerp(posture.rotation.x, swimPitch, swimBlend);
      for (const [side, arm, leg] of [[-1, leftArm, leftLeg], [1, rightArm, rightLeg]]) {
        arm.upper.rotation.x = THREE.MathUtils.lerp(arm.upper.rotation.x, .45 + Math.sin(stroke + side) * .75 * strength, swimBlend);
        arm.upper.rotation.y = THREE.MathUtils.lerp(arm.upper.rotation.y, side * .12, swimBlend);
        arm.upper.rotation.z = THREE.MathUtils.lerp(arm.upper.rotation.z, side * .52, swimBlend);
        arm.lower.rotation.x = THREE.MathUtils.lerp(arm.lower.rotation.x, -.7 + Math.cos(stroke + side) * .25, swimBlend);
        const kick = Math.sin(stroke * 1.5 + side * Math.PI / 2) * .3 * strength;
        leg.upper.rotation.x = THREE.MathUtils.lerp(leg.upper.rotation.x, kick, swimBlend);
        leg.lower.rotation.x = THREE.MathUtils.lerp(leg.lower.rotation.x, -.25 - Math.max(0, -kick), swimBlend);
      }
    }
    body.position.y -= pose.crouch * .24 * pose.weight;
    body.rotation.x += pose.lean * (transfer ? 1 : pose.weight);
    for (const leg of [leftLeg, rightLeg]) {
      if (pose.jump) {
        // Equal/opposite knee bend shortens the .94m planted leg by the hip dip.
        const squat = Math.acos(1 - pose.crouch * .24 * pose.weight / .94);
        const tuck = .55 * pose.jump.tuck * pose.weight;
        leg.upper.rotation.x += squat + tuck;
        leg.lower.rotation.x -= 2 * (squat + tuck);
      } else {
        leg.upper.rotation.x += pose.crouch * .65 * pose.weight;
        leg.lower.rotation.x -= pose.crouch * 1.05 * pose.weight;
      }
    }
    for (const [side, name, arm] of [[-1, 'left', leftArm], [1, 'right', rightArm]]) {
      const point = handTargets?.[name];
      if (point) {
        target.set(point.x ?? point[0], point.y ?? point[1], point.z ?? point[2]);
        group.localToWorld(target); body.worldToLocal(target);solveHeld(arm,target,side,transfer?.handWeight??1,body,gripAxis?.isVector3?gripAxis:gripAxis?.[name]);
      } else if (pose[name] && !broomAction) {
        target.fromArray(pose[name]); solveArm(arm, target, side, transfer?.handWeight??pose.weight);
      } else if (sit > .001 && !riding && !swimming) {
        target.fromArray(RIDE_HAND_TARGETS[name]); solveArm(arm, target, side, sit);
      }
    }
    eyes.scale.y = 1 + Math.sin(time * 1.8) * 0.08;
    const goal=handGrip??(transfer ? .12 :riding?flight:sit>.001 ? .12*sit :handTargets ? .35 :action?.kind==='element-fire' ? .85*pose.weight :action?.kind==='giant' ? .9*pose.weight :action?.kind==='element-lightning' ? .3*pose.weight :0);
    const casting=riding&&!broomAction&&action?.kind?.startsWith('element-'),castGrip=action?.kind==='element-fire'?.85:action?.kind==='element-lightning'?.3:0;
    const wanted=side=>{
      let value=typeof goal==='number'?goal:goal[side]??0;
      if(handGrip==null&&(transfer||sit>.001)&&handTargets?.[side]&&(gripAxis?.isVector3||gripAxis?.[side]))value=.9*(transfer?1:sit);
      value*=transfer?.grip??1;
      return casting?THREE.MathUtils.lerp(value,castGrip,pose.weight):value;
    };
    gripLeft=transfer?wanted('left'):THREE.MathUtils.lerp(gripLeft,wanted('left'),blend);gripRight=transfer?wanted('right'):THREE.MathUtils.lerp(gripRight,wanted('right'),blend);
    const displayed = armTransition?.apply(delta, time, armPoseKey(action, time, mode, broom, seated, handTargets, wave, conversing), true, gripLeft, gripRight);
    shownGripLeft=displayed?.left??gripLeft;shownGripRight=displayed?.right??gripRight;
    updateSkeletonHands(group,{grip:{left:displayed?.left??gripLeft,right:displayed?.right??gripRight}});
  }

  update(0);
  armTransition = armPoseTransition(leftArm, rightArm);
  const unregisterArt=authoredArt?registerSkeletonArt({group,body,head,eyes,leftArm,rightArm,leftLeg,rightLeg},{accent,npc}):()=>{};
  // Geometry and materials are shared; removing an avatar must not dispose them.
  return { group, update, getHandPosition(side = 'right', target = new THREE.Vector3()) {
    const arm = side === 'left' ? leftArm : side === 'right' ? rightArm : null;
    return arm ? arm.hand.getWorldPosition(target) : null;
  }, getHandQuaternion(side = 'right', target = new THREE.Quaternion()) {
    const arm = side === 'left' ? leftArm : side === 'right' ? rightArm : null;
    return arm ? arm.hand.getWorldQuaternion(target) : null;
  }, getHandGrip(side = 'right') {
    return side==='left'?shownGripLeft:side==='right'?shownGripRight:0;
  }, dispose() { unregisterArt();group.removeFromParent(); } };
}

export function createFirstPersonHands(camera) {
  const group = new THREE.Group(); group.name = 'skeleton-first-person-hands'; group.position.set(0, -1.745, -.18); group.visible = false; camera.add(group);
  const arms = { left: limb(group, -1), right: limb(group, 1) }, solve = armSolver(), target = new THREE.Vector3();
  for (const [name, side] of [['left', -1], ['right', 1]]) {
    arms[name].upper.rotation.z = side * .055; arms[name].lower.rotation.x = -.13;
  }
  let greeting = 0;
  let gripLeft=0,gripRight=0;
  const solveHeld=heldHandSolver(solve);
  const armTransition = armPoseTransition(arms.left, arms.right);
  // Shared skeleton geometry is reused; the camera rig adds no prop or body mesh.
  group.traverse(object => { if (object.isMesh) object.castShadow = false; });
  const unregisterArt=registerSkeletonArt({group,leftArm:arms.left,rightArm:arms.right},{firstPerson:true});
  return {
    group,
    getHandPosition(side = 'right', target = new THREE.Vector3()) { return arms[side]?.hand.getWorldPosition(target) ?? null; },
    getHandQuaternion(side = 'right', target = new THREE.Quaternion()) { return arms[side]?.hand.getWorldQuaternion(target) ?? null; },
    update(dt, { active = false, seated = false, action = null, time = 0, handTargets = null, handGrip = null, gripAxis = null, handWeight = 1, broom = false, mode = 'walk', wave = false } = {}) {
      armTransition.capture();
      const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      const pose = getActionPose(action, time), transfer = pose.ride, busy = isActionBusy(action, time);
      const seatBlend = transfer?.seatBlend ?? Number(Boolean(seated));
      const swimming = ['swim', 'dive'].includes(mode);
      greeting = THREE.MathUtils.lerp(greeting, wave && !busy && !handTargets && !broom && !swimming ? 1 : 0, 1 - Math.exp(-Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, .1)) * 12));
      if (!active) {
        armTransition.hide();
        armTransition.apply(0, time, armPoseKey(null, time, 'walk', false, false, null, false), false, gripLeft, gripRight);
        group.visible = false; return;
      }
      const requestedVisible = !!active && (busy || seated || transfer?.handWeight > .001 || !!handTargets || broom || swimming || greeting > .01);
      for (const [name, side] of [['left', -1], ['right', 1]]) {
        const arm = arms[name]; arm.upper.rotation.set(.55 * seatBlend, 0, side * .055); arm.lower.rotation.set(-.13, 0, 0);
        const grip = handTargets?.[name];
        if (grip) {
          target.set(grip.x ?? grip[0], grip.y ?? grip[1], grip.z ?? grip[2]);
          target.sub(group.position);solveHeld(arm,target,side,handWeight*(transfer?.handWeight??1),group,gripAxis?.isVector3?gripAxis:gripAxis?.[name]);
          if(broom&&pose[name]&&!action?.kind?.startsWith('broom-'))solve(arm,target.fromArray(pose[name]),side,pose.weight);
        } else if (broom || (busy && action.kind.startsWith('broom-'))) {
          target.set(side * .047, 1.13, -.38); solve(arm, target, side, busy ? Math.max(pose.weight, pose.mount) : 1);
        } else if (pose[name]) solve(arm, target.fromArray(pose[name]), side, transfer?.handWeight??pose.weight);
        else if (seated) solve(arm, target.fromArray(RIDE_HAND_TARGETS[name]), side, 1);
        else if (swimming) { arm.upper.rotation.set(.65 + Math.sin(time * 3.2 + side) * .65, 0, side * .48); arm.lower.rotation.x = -.65; }
        else if (name === 'right' && greeting > .01) { target.set(.4 + Math.sin(time * 8) * .045, 1.67, -.35); solve(arm, target, side, greeting); }
      }
      const blend=1-Math.exp(-Math.min(delta,.1)*12),goal=handGrip??(transfer||seated ? .12 :broom?1:handTargets ? .35 :action?.kind==='element-fire' ? .85*pose.weight :action?.kind==='giant' ? .9*pose.weight :action?.kind==='element-lightning' ? .3*pose.weight :0);
      const casting=broom&&action?.kind?.startsWith('element-'),castGrip=action?.kind==='element-fire'?.85:action?.kind==='element-lightning'?.3:0;
      const wanted=side=>{
        let value=typeof goal==='number'?goal:goal[side]??0;
        if(handGrip==null&&(transfer||seated)&&handTargets?.[side]&&(gripAxis?.isVector3||gripAxis?.[side]))value=.9;
        value*=transfer?.grip??1;
        return casting?THREE.MathUtils.lerp(value,castGrip,pose.weight):value;
      };
      gripLeft=transfer?wanted('left'):THREE.MathUtils.lerp(gripLeft,wanted('left'),blend);gripRight=transfer?wanted('right'):THREE.MathUtils.lerp(gripRight,wanted('right'),blend);
      const displayed = armTransition.apply(delta, time, armPoseKey(action, time, mode, broom, seated, handTargets, wave), requestedVisible, gripLeft, gripRight);
      group.visible = displayed.visible;
      updateSkeletonHands(group,{grip:{left:displayed.left,right:displayed.right}});
    },
    dispose() { unregisterArt();group.removeFromParent(); },
  };
}

export function createNPCs(scene) {
  const ticket = (rideId, role, accent, greeting, lines) => {
    const { id, name, position } = TICKET_NPCS[rideId];
    return [id, name, role, position.x, position.z, accent, greeting, lines, rideId];
  };
  const definitions = [
    ['usher', '骨骨园长', '园区向导', 3.8, 39, 0xffa35c,
      '欢迎来到万圣节游乐园，白天乘风，夜晚见鬼！',
      ['想乘坐设施，先找门口售票员，靠近按 E 对话。', '按 V 切换视角，按 N 看看夜间园区。', '我和同事暂时都是骷髅兵，正式角色正在赶来。']],
    ticket('ferris', '摩天轮售票员', 0x73d9cb,
      '坐上摩天轮，把整座乐园装进眼睛里。',
      ['按 1 领取体验票入场，倒计时后转一整圈。', '设施运行中请等下一班，晚上从最高处看看南瓜灯。']),
    ticket('pirate', '海盗船售票员', 0xefb35c,
      '欢迎登船！我的骨头早就习惯摇摆了。',
      ['按 1 领取体验票入场，跟我一起出航。', '设施运行中请等下一班，船会沿着摆动轨迹运行。']),
    ticket('carousel', '旋转木马售票员', 0xe998a1,
      '选一匹木马，我们一起慢慢转一圈。',
      ['按 1 领取体验票入场，白天看彩色顶棚，夜晚看一整圈暖灯。', '设施运行中请等下一班，拍照时可以切到第三人称。']),
    ticket('coaster', '过山车售票员', 0x8ab5eb,
      '下一班过山车即将出发，勇气准备好了吗？',
      ['按 1 领取体验票入场，沿着道路找入口，别跨过护栏。', '设施运行中请等下一班，乘坐时可以环顾四周。']),
    ['haunted-guide', '守夜人', '鬼屋守门员', 4.5, -29, 0xb6cf75,
      '嘘，白天这里在排练，夜晚才是他们的主场。',
      ['鬼屋建筑已经就位，合作解谜将在后续版本开放。', '现在可以先逛园区、乘坐设施，认识其他骷髅同事。']],
    ['parade-a', '巡游小骨', '巡游队员', -17.5, 7, 0xf4b66c,
      '跟上我的步子，一起把夜晚走得热热闹闹。',
      ['百鬼巡游会沿着星湖环路出发。', '看到朋友就挥挥手，骷髅也喜欢交朋友。']],
    ['parade-b', '巡游阿白', '巡游队员', 17.5, 7, 0x79d5cc,
      '放心，我只是有点瘦，不会吓你。',
      ['按住 Shift 可以奔跑，不过别错过路边的小惊喜。', '下一次见面，也许我们已经换上新衣服。']],
  ];
  return definitions.map(([id, name, role, x, z, accent, greeting, lines, rideId = null], index) => {
    const avatar = createSkeleton({ accent, npc: true });
    const position = new THREE.Vector3(x, rideId ? TICKET_NPCS[rideId].position.y : 0, z);
    avatar.group.position.copy(position);
    avatar.group.rotation.y = rideId ? Math.PI : index % 2 ? Math.PI / 3 : -Math.PI / 3;
    scene.add(avatar.group);
    const route = id.startsWith('parade') ? Array.from({ length: 16 }, (_, i) => {
      const angle = i / 16 * Math.PI * 2 + (id === 'parade-a' ? Math.PI : 0);
      return new THREE.Vector3(Math.cos(angle) * 17.5, 0, 7 + Math.sin(angle) * 20.5);
    }) : [];
    return { id, name, role, position, avatar, greeting, lines, route, rideId };
  });
}
