export const FACE_SHAPE_FIELDS = Object.freeze({
  jaw: '下颌宽度',
  cheeks: '颧骨宽度',
  eyeSize: '眼睛大小',
  eyeSpacing: '双眼间距',
  noseWidth: '鼻翼宽度',
  noseLength: '鼻梁长度',
  mouthWidth: '嘴唇宽度',
});

export const FACE_SKIN_TONES = Object.freeze({
  original: '原色', ivory: '浅象牙', warm: '暖米色', amber: '蜜糖色', deep: '深棕色',
});

export const FACE_HAIR_TONES = Object.freeze({
  original: '原色', ink: '墨黑', brown: '栗棕', plum: '莓紫', silver: '灰白',
});

const shapeNames = Object.keys(FACE_SHAPE_FIELDS);

export function normalizeFaceShape(value) {
  const shape = {};
  for (const name of shapeNames) {
    const amount = value?.[name];
    shape[name] = Number.isFinite(amount)
      ? Math.round(Math.max(-1, Math.min(1, amount)) * 100) / 100 || 0
      : 0;
  }
  shape.skin = typeof value?.skin === 'string' && Object.hasOwn(FACE_SKIN_TONES, value.skin) ? value.skin : 'original';
  shape.hair = typeof value?.hair === 'string' && Object.hasOwn(FACE_HAIR_TONES, value.hair) ? value.hair : 'original';
  return shape;
}

export function faceShapeKey(value) {
  return Object.values(normalizeFaceShape(value)).join(',');
}
