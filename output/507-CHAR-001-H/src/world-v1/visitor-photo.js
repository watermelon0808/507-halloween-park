import { normalizeFaceShape } from './face-shape.js';

const assetBase = new URL('../../assets/world-v1/visitor-photo/', import.meta.url);
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_IMAGE_EDGE = 896;

let detector;

function loadDetector() {
  if (detector) return detector;
  const modelPath = new URL('face_landmarker.task', assetBase).href;
  detector = import(new URL('vision_bundle.mjs', assetBase).href)
    .then(async ({ FaceLandmarker, FilesetResolver }) => {
      const files = await FilesetResolver.forVisionTasks(new URL('wasm', assetBase).href);
      return FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 2,
        minFaceDetectionConfidence: .48,
        minFacePresenceConfidence: .48,
      });
    }).catch(() => {
      detector = undefined;
      throw new Error('本机人脸分析工具没能加载，请重试或直接捏脸。');
    });
  return detector;
}

async function decodePhoto(photo) {
  if (!(photo instanceof Blob) || photo.size === 0) throw new Error('请选择一张正面照片。');
  if (photo.size > MAX_FILE_BYTES) throw new Error('请选一张 16 MB 以内的照片。');
  if (photo.type && !/^image\/(?:jpeg|png|webp|avif|heic|heif)$/i.test(photo.type)) {
    throw new Error('请使用 JPG、PNG 或 WebP 照片。');
  }
  if (typeof createImageBitmap === 'function') {
    // Browsers that can show a particular phone format may still lack its ImageBitmap decoder.
    try { return await createImageBitmap(photo, { imageOrientation: 'from-image' }); }
    catch { /* fall through to the browser's image decoder */ }
  }
  const url = URL.createObjectURL(photo);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new Error('这张照片无法打开，请转换成 JPG 或 PNG 后重试。');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const toControl = (ratio, neutral, span) => (ratio - neutral) / span;

function shapeFromFace(landmarks, width, height) {
  const point = index => ({ x: landmarks[index].x * width, y: landmarks[index].y * height });
  const eyeLeft = midpoint(point(33), point(133));
  const eyeRight = midpoint(point(362), point(263));
  const eyeCenter = midpoint(eyeLeft, eyeRight);
  const eyeDistance = between(eyeLeft, eyeRight);
  const eyeAxis = { x: (eyeRight.x - eyeLeft.x) / eyeDistance, y: (eyeRight.y - eyeLeft.y) / eyeDistance };
  const upright = { x: -eyeAxis.y, y: eyeAxis.x };
  const across = (a, b) => Math.abs((a.x - b.x) * eyeAxis.x + (a.y - b.y) * eyeAxis.y);
  const vertical = (a, b) => Math.abs((a.x - b.x) * upright.x + (a.y - b.y) * upright.y);
  const cheekWidth = across(point(234), point(454));
  const faceHeight = vertical(point(152), point(10));
  const nose = point(1);
  if (!Number.isFinite(cheekWidth) || cheekWidth < 72 || faceHeight < 80) {
    throw new Error('脸在照片里太小，请靠近镜头或先裁剪到头肩范围。');
  }
  if (across(nose, eyeCenter) > eyeDistance * .25 || Math.abs(eyeAxis.y) > .44) {
    throw new Error('请换一张脸朝镜头、头部摆正的照片。');
  }

  return {
    jaw: toControl(across(point(172), point(397)) / cheekWidth, .79, .18),
    cheeks: toControl(cheekWidth / faceHeight, .68, .18),
    eyeSize: toControl((across(point(33), point(133)) + across(point(362), point(263))) / cheekWidth, .44, .12),
    eyeSpacing: toControl(eyeDistance / cheekWidth, .46, .12),
    noseWidth: toControl(across(point(98), point(327)) / cheekWidth, .25, .12),
    noseLength: toControl(vertical(point(168), point(2)) / faceHeight, .20, .11),
    mouthWidth: toControl(across(point(61), point(291)) / cheekWidth, .39, .16),
  };
}

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function colorFromFace(context, landmarks, width, height) {
  const point = index => ({ x: landmarks[index].x * width, y: landmarks[index].y * height });
  const pixels = context.getImageData(0, 0, width, height).data;
  const radius = Math.max(1, Math.round(between(point(234), point(454)) / 34));
  const samplesAt = ({ x, y }) => {
    const colors = [];
    for (let dy = -radius; dy <= radius; dy += radius) {
      for (let dx = -radius; dx <= radius; dx += radius) {
        const px = Math.round(x + dx), py = Math.round(y + dy);
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        const offset = (py * width + px) * 4;
        if (pixels[offset + 3] < 232) continue;
        const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
        colors.push({ r, g, b, light: .213 * r + .715 * g + .072 * b });
      }
    }
    return colors;
  };

  const cheekCenters = [50, 280, 117, 346].map(point);
  const warm = cheekCenters.flatMap(samplesAt).filter(({ r, g, b, light }) =>
    r > g + 5 && r > b + 10 && light > 28 && light < 245);
  const skinLight = warm.length >= 12 ? median(warm.map(pixel => pixel.light)) : null;
  const skin = skinLight === null ? 'original' : skinPalette(skinLight);

  const top = point(10);
  const brow = point(151);
  const delta = { x: top.x - brow.x, y: top.y - brow.y };
  const scalp = [.46, .9, 1.4].map(factor => ({ x: top.x + delta.x * factor, y: top.y + delta.y * factor }));
  const hairSamples = scalp.flatMap(samplesAt);
  const sortedHair = hairSamples.sort((a, b) => a.light - b.light);
  const typicalHair = sortedHair[Math.floor(sortedHair.length * .43)];
  const scalpIsConsistent = sortedHair.length >= 12 && sortedHair.at(-3).light - sortedHair[2].light < 55;
  let hair = 'original';
  if (scalpIsConsistent && skinLight !== null && typicalHair.light < skinLight - 24) {
    const chroma = Math.max(typicalHair.r, typicalHair.g, typicalHair.b) - Math.min(typicalHair.r, typicalHair.g, typicalHair.b);
    if (typicalHair.light < 68) hair = 'ink';
    else if (chroma < 18 && typicalHair.light >= 102) hair = 'silver';
    else if (typicalHair.r > typicalHair.b + 16) hair = 'brown';
  }
  return { skin, hair };
}

function skinPalette(light) {
  if (light >= 194) return 'ivory';
  if (light >= 151) return 'warm';
  if (light >= 105) return 'amber';
  return 'deep';
}

// Photos, pixels and landmarks stay in this call. Only editable controls are returned.
export async function suggestVisitorFace(photo) {
  const image = await decodePhoto(photo);
  const canvas = document.createElement('canvas');
  try {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (Math.min(width, height) < 120) throw new Error('照片太小，请换一张清晰的正面照片。');
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const task = await loadDetector();
    const { faceLandmarks } = task.detect(canvas);
    if (!faceLandmarks.length) throw new Error('这张照片里没找到清晰的脸，请试试光线均匀的正面照。');
    if (faceLandmarks.length > 1) throw new Error('请改用只有一个人的照片。');
    const points = faceLandmarks[0];
    return normalizeFaceShape({
      ...shapeFromFace(points, canvas.width, canvas.height),
      ...colorFromFace(context, points, canvas.width, canvas.height),
    });
  } finally {
    image.close?.();
    canvas.width = canvas.height = 1;
  }
}
