export const FEATURE_DIM = 18;

const ANCHOR_WEIGHT = 3.0;
const HEAD_SAMPLE_WEIGHT = 3.5;
const CLICK_WEIGHT = 1.0;

const MAX_ANCHORS = 180;
const MAX_HEAD_SAMPLES = 180;
const MAX_CLICKS = 100;

const HUBER_DELTA = 0.08;
const IRLS_ITERS = 3;

const PUPIL_SCALE_X = 5.0;
const PUPIL_SCALE_Y = 8.0;
const BLENDSHAPE_SCALE = 1.5;
const SCALE_CENTER = 0.15;

const BIN_YAW = 0.12;
const BIN_PITCH = 0.1;
const BIN_SCALE = 0.02;

const TARGET_YAW_SPAN = 0.45;
const TARGET_PITCH_SPAN = 0.3;
const TARGET_SCALE_SPAN = 0.04;

function validPoint(landmarks, index) {
  const p = landmarks[index];
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  return p;
}

function irisCenter(landmarks, start) {
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (let i = start; i < start + 5; i++) {
    const p = validPoint(landmarks, i);
    if (!p) continue;
    sx += p.x;
    sy += p.y;
    count++;
  }
  if (count === 0) return null;
  return { x: sx / count, y: sy / count };
}

function eyeMetrics(landmarks, outerIdx, innerIdx, topIdx, bottomIdx, irisStart) {
  const outer = validPoint(landmarks, outerIdx);
  const inner = validPoint(landmarks, innerIdx);
  const top = validPoint(landmarks, topIdx);
  const bottom = validPoint(landmarks, bottomIdx);
  const iris = irisCenter(landmarks, irisStart);
  if (!outer || !inner || !top || !bottom || !iris) return null;

  const w = Math.hypot(inner.x - outer.x, inner.y - outer.y);
  if (w < 1e-5) return null;
  const h = Math.hypot(bottom.y - top.y, bottom.x - top.x);
  if (h / w < 0.08) return null;

  const cornerMidX = (outer.x + inner.x) / 2;
  const cornerMidY = (outer.y + inner.y) / 2;
  const lidMidY = (top.y + bottom.y) / 2;
  // Blend corner midpoint with eyelid aperture midpoint for stable vertical tracking.
  const refY = 0.6 * cornerMidY + 0.4 * lidMidY;

  let angle = Math.atan2(inner.y - outer.y, inner.x - outer.x);
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle < -Math.PI / 2) angle += Math.PI;

  const dx = iris.x - cornerMidX;
  const dy = iris.y - refY;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  return {
    cx: cornerMidX,
    cy: cornerMidY,
    x: ((dx * cos - dy * sin) / w) * PUPIL_SCALE_X,
    y: ((dx * sin + dy * cos) / w) * PUPIL_SCALE_Y,
    w,
  };
}

function eyeCenter(landmarks, outerIdx, innerIdx) {
  const outer = validPoint(landmarks, outerIdx);
  const inner = validPoint(landmarks, innerIdx);
  if (!outer || !inner) return null;
  return {
    x: (outer.x + inner.x) / 2,
    y: (outer.y + inner.y) / 2,
  };
}

function extractEyeLookBlendshapes(blendshapes) {
  if (!Array.isArray(blendshapes) || blendshapes.length === 0) {
    return { bx: 0, by: 0 };
  }
  const scores = Object.create(null);
  for (let i = 0; i < blendshapes.length; i++) {
    const b = blendshapes[i];
    if (!b || typeof b.categoryName !== "string" || !Number.isFinite(b.score)) continue;
    scores[b.categoryName] = b.score;
  }
  const outL = scores.eyeLookOutLeft ?? 0;
  const inL = scores.eyeLookInLeft ?? 0;
  const upL = scores.eyeLookUpLeft ?? 0;
  const downL = scores.eyeLookDownLeft ?? 0;
  const outR = scores.eyeLookOutRight ?? 0;
  const inR = scores.eyeLookInRight ?? 0;
  const upR = scores.eyeLookUpRight ?? 0;
  const downR = scores.eyeLookDownRight ?? 0;

  // Consistent horizontal sign: positive looking toward user's left (camera right).
  const lx = outL - inL;
  const rx = inR - outR;
  const ly = downL - upL;
  const ry = downR - upR;
  return {
    bx: ((lx + rx) / 2) * BLENDSHAPE_SCALE,
    by: ((ly + ry) / 2) * BLENDSHAPE_SCALE,
  };
}

function headPose(matrix, landmarks, leftCenter, rightCenter, fx, fy, fs) {
  if (matrix && matrix.length >= 16) {
    // Auto-detect row-major vs column-major 4x4 matrix via translation entries.
    const rowTrans = Math.abs(matrix[3]) + Math.abs(matrix[7]) + Math.abs(matrix[11]);
    const colTrans = Math.abs(matrix[12]) + Math.abs(matrix[13]) + Math.abs(matrix[14]);
    const isRowMajor = rowTrans > colTrans + 1e-6;

    const r10 = isRowMajor ? matrix[4] : matrix[1];
    const r11 = matrix[5];
    const r02 = isRowMajor ? matrix[2] : matrix[8];
    const r12 = isRowMajor ? matrix[6] : matrix[9];
    const r22 = matrix[10];
    if (
      Number.isFinite(r10) &&
      Number.isFinite(r11) &&
      Number.isFinite(r02) &&
      Number.isFinite(r12) &&
      Number.isFinite(r22)
    ) {
      return {
        yaw: Math.atan2(r02, r22),
        pitch: Math.atan2(-r12, Math.hypot(r02, r22)),
        roll: Math.atan2(r10, r11),
      };
    }
  }
  const nose = validPoint(landmarks, 1);
  return {
    yaw: nose ? (nose.x - fx) / fs : 0,
    pitch: nose ? (nose.y - fy) / fs : 0,
    roll: Math.atan2(rightCenter.y - leftCenter.y, rightCenter.x - leftCenter.x),
  };
}

export function extractPoseInfo(landmarks, matrix) {
  if (!landmarks || landmarks.length < 1) return null;

  const leftCenter = eyeCenter(landmarks, 33, 133);
  const rightCenter = eyeCenter(landmarks, 263, 362);
  if (!leftCenter || !rightCenter) return null;

  const fx = (leftCenter.x + rightCenter.x) / 2;
  const fy = (leftCenter.y + rightCenter.y) / 2;
  const fs = Math.hypot(rightCenter.x - leftCenter.x, rightCenter.y - leftCenter.y);
  if (!Number.isFinite(fs) || fs < 1e-5) return null;

  const { yaw, pitch, roll } = headPose(matrix, landmarks, leftCenter, rightCenter, fx, fy, fs);
  if (
    !Number.isFinite(yaw) ||
    !Number.isFinite(pitch) ||
    !Number.isFinite(roll) ||
    !Number.isFinite(fx) ||
    !Number.isFinite(fy)
  ) {
    return null;
  }
  return { yaw, pitch, roll, fx, fy, fs };
}

export function extractGazeFeatures(landmarks, matrix, blendshapes, quality = {}) {
  if (!landmarks || landmarks.length < 478) return null;

  const glareLeft = Number.isFinite(quality?.glareLeft) ? quality.glareLeft : 0;
  const glareRight = Number.isFinite(quality?.glareRight) ? quality.glareRight : 0;
  if (glareLeft > 0.55 && glareRight > 0.55) return null;

  if (Array.isArray(blendshapes)) {
    for (let i = 0; i < blendshapes.length; i++) {
      const b = blendshapes[i];
      if (!b || !Number.isFinite(b.score)) continue;
      if ((b.categoryName === "eyeBlinkLeft" || b.categoryName === "eyeBlinkRight") && b.score > 0.55) {
        return null;
      }
    }
  }

  const left = eyeMetrics(landmarks, 33, 133, 159, 145, 468);
  const right = eyeMetrics(landmarks, 263, 362, 386, 374, 473);
  if (!left || !right) return null;

  const fx = (left.cx + right.cx) / 2;
  const fy = (left.cy + right.cy) / 2;
  const fs = Math.hypot(right.cx - left.cx, right.cy - left.cy);
  if (fs < 1e-5) return null;

  let lx = left.x;
  let ly = left.y;
  let rx = right.x;
  let ry = right.y;

  // Single-eye glare fallback keeps binocular average accurate when one lens catches specular glare.
  if (glareLeft > 0.35 && glareRight < 0.15) {
    lx = rx;
    ly = ry;
  } else if (glareRight > 0.35 && glareLeft < 0.15) {
    rx = lx;
    ry = ly;
  }

  const wl2 = left.w * left.w;
  const wr2 = right.w * right.w;
  const wSum = wl2 + wr2;
  const mx = wSum > 0 ? (lx * wl2 + rx * wr2) / wSum : (lx + rx) / 2;
  const my = wSum > 0 ? (ly * wl2 + ry * wr2) / wSum : (ly + ry) / 2;
  const { bx, by } = extractEyeLookBlendshapes(blendshapes);
  const { yaw, pitch, roll } = headPose(
    matrix,
    landmarks,
    { x: left.cx, y: left.cy },
    { x: right.cx, y: right.cy },
    fx,
    fy,
    fs,
  );
  const sc = fs - SCALE_CENTER;

  // Pupil-first, translation-invariant 18-dim feature vector (no raw fx/fy).
  const features = [
    1,
    lx,
    ly,
    rx,
    ry,
    mx,
    my,
    bx,
    by,
    mx * mx,
    my * my,
    mx * my,
    mx * mx * mx,
    my * my * my,
    yaw,
    pitch,
    roll,
    sc,
  ];
  return features.every(Number.isFinite) ? features : null;
}

function isFeatureVector(vec) {
  return Array.isArray(vec) && vec.length === FEATURE_DIM && vec.every(Number.isFinite);
}

export function trimAnchorBurst(featuresList, keepRatio = 0.7) {
  if (!Array.isArray(featuresList)) return [];
  const valid = featuresList.filter(isFeatureVector);
  if (valid.length <= 3) return valid;

  const mxs = valid.map((f) => f[5]).sort((a, b) => a - b);
  const mys = valid.map((f) => f[6]).sort((a, b) => a - b);
  const mid = Math.floor(valid.length / 2);
  const medX = valid.length % 2 === 1 ? mxs[mid] : (mxs[mid - 1] + mxs[mid]) / 2;
  const medY = valid.length % 2 === 1 ? mys[mid] : (mys[mid - 1] + mys[mid]) / 2;

  const ratio = Number.isFinite(keepRatio) ? Math.max(0.1, Math.min(1, keepRatio)) : 0.7;
  const keepCount = Math.max(3, Math.ceil(valid.length * ratio));

  return valid
    .map((f) => ({ f, d: Math.hypot(f[5] - medX, f[6] - medY) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, keepCount)
    .map((entry) => entry.f);
}

function smoothingAlpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuroFilter {
  constructor({ minCutoff = 1.0, beta = 0.007, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this._x = null;
    this._dx = 0;
    this._t = null;
  }

  filter(val, timestampSec) {
    if (!Number.isFinite(val)) return this._x ?? val;
    if (this._t === null || !Number.isFinite(timestampSec)) {
      this._x = val;
      this._dx = 0;
      this._t = Number.isFinite(timestampSec) ? timestampSec : 0;
      return val;
    }
    const dt = timestampSec - this._t;
    if (!(dt > 0)) return this._x;

    const dx = (val - this._x) / dt;
    const aD = smoothingAlpha(this.dCutoff, dt);
    const edx = aD * dx + (1 - aD) * this._dx;
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const a = smoothingAlpha(cutoff, dt);
    const x = a * val + (1 - a) * this._x;

    this._x = x;
    this._dx = edx;
    this._t = timestampSec;
    return x;
  }

  reset() {
    this._x = null;
    this._dx = 0;
    this._t = null;
  }
}

function isValidSample(sample) {
  return Boolean(
    sample &&
      typeof sample === "object" &&
      isFeatureVector(sample.features) &&
      Number.isFinite(sample.x) &&
      Number.isFinite(sample.y),
  );
}

function cloneSamples(samples) {
  return samples.map((s) => ({ features: [...s.features], x: s.x, y: s.y }));
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < FEATURE_DIM; i++) sum += a[i] * b[i];
  return sum;
}

function poseBinKey(features) {
  const yb = Math.floor(features[14] / BIN_YAW);
  const pb = Math.floor(features[15] / BIN_PITCH);
  const sb = Math.floor(features[17] / BIN_SCALE);
  return `${yb},${pb},${sb}`;
}

function evictPoseDiverse(bucket, maxSize) {
  while (bucket.length > maxSize) {
    const counts = new Map();
    for (let i = 0; i < bucket.length; i++) {
      const k = poseBinKey(bucket[i].features);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    let worstBin = null;
    let worstCount = -1;
    for (const [k, c] of counts) {
      if (c > worstCount) {
        worstCount = c;
        worstBin = k;
      }
    }
    let removeIdx = 0;
    for (let i = 0; i < bucket.length; i++) {
      if (poseBinKey(bucket[i].features) === worstBin) {
        removeIdx = i;
        break;
      }
    }
    bucket.splice(removeIdx, 1);
  }
}

function solveLinear(matrix, rhs) {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(a[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(a[row][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = row;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
    }

    const pivot = a[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = a[row][col] / pivot;
      for (let j = col; j <= n; j++) {
        a[row][j] -= factor * a[col][j];
      }
    }
  }

  const sol = new Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let sum = a[row][n];
    for (let col = row + 1; col < n; col++) {
      sum -= a[row][col] * sol[col];
    }
    const val = sum / a[row][row];
    if (!Number.isFinite(val)) return null;
    sol[row] = val;
  }
  return sol;
}

// Tiered regularization: keep pupil terms responsive while preventing head terms from dominating.
function regDiagonal(hasRichHead) {
  const headLambda = hasRichHead ? 0.06 : 0.18;
  return [
    0,      // 0: bias
    0.008,  // 1: lx
    0.008,  // 2: ly
    0.008,  // 3: rx
    0.008,  // 4: ry
    0.008,  // 5: mx
    0.008,  // 6: my
    0.008,  // 7: bx
    0.008,  // 8: by
    0.06,   // 9: mx^2
    0.06,   // 10: my^2
    0.06,   // 11: mx*my
    0.08,   // 12: mx^3
    0.08,   // 13: my^3
    headLambda, // 14: yaw
    headLambda, // 15: pitch
    headLambda, // 16: roll
    headLambda, // 17: fs - 0.15
  ];
}

function solveRidgeOnce(weighted, scales, diag) {
  const A = Array.from({ length: FEATURE_DIM }, () => new Array(FEATURE_DIM).fill(0));
  const bx = new Array(FEATURE_DIM).fill(0);
  const by = new Array(FEATURE_DIM).fill(0);

  for (let idx = 0; idx < weighted.length; idx++) {
    const { s, w: baseW } = weighted[idx];
    const w = baseW * scales[idx];
    const f = s.features;
    for (let i = 0; i < FEATURE_DIM; i++) {
      const wf = w * f[i];
      bx[i] += wf * s.x;
      by[i] += wf * s.y;
      for (let j = i; j < FEATURE_DIM; j++) {
        A[i][j] += wf * f[j];
      }
    }
  }

  for (let i = 0; i < FEATURE_DIM; i++) {
    A[i][i] += diag[i];
    for (let j = 0; j < i; j++) {
      A[i][j] = A[j][i];
    }
  }

  const wx = solveLinear(A, bx);
  const wy = solveLinear(A, by);
  if (!wx || !wy) return null;
  return { wx, wy };
}

function solveRidge(weighted, hasRichHead = false) {
  if (weighted.length < 4) return null;
  const diag = regDiagonal(hasRichHead);
  let scales = new Array(weighted.length).fill(1);
  let model = null;

  for (let iter = 0; iter < IRLS_ITERS; iter++) {
    const next = solveRidgeOnce(weighted, scales, diag);
    if (!next) return model;
    model = next;
    if (iter + 1 >= IRLS_ITERS) break;
    scales = new Array(weighted.length);
    for (let idx = 0; idx < weighted.length; idx++) {
      const s = weighted[idx].s;
      const r = Math.hypot(dot(model.wx, s.features) - s.x, dot(model.wy, s.features) - s.y);
      scales[idx] = r <= HUBER_DELTA ? 1 : HUBER_DELTA / r;
    }
  }
  return model;
}

export class GazeCalibrator {
  constructor() {
    this.anchors = [];
    this.headSamples = [];
    this.clicks = [];
    this.settings = { glassesMode: true };
    this.wx = null;
    this.wy = null;
  }

  setSettings(partial) {
    if (!partial || typeof partial !== "object") return;
    if (typeof partial.glassesMode === "boolean") {
      this.settings.glassesMode = partial.glassesMode;
    }
  }

  setAnchors(samples) {
    this.anchors = Array.isArray(samples)
      ? samples
          .filter(isValidSample)
          .slice(-MAX_ANCHORS)
          .map((s) => ({ features: [...s.features], x: s.x, y: s.y }))
      : [];
  }

  addAnchor(features, x, y) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    this.anchors.push({ features: [...features], x, y });
    while (this.anchors.length > MAX_ANCHORS) this.anchors.shift();
    return true;
  }

  addHeadSample(features, x, y) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    this.headSamples.push({ features: [...features], x, y });
    evictPoseDiverse(this.headSamples, MAX_HEAD_SAMPLES);
    return true;
  }

  clearHeadSamples() {
    this.headSamples = [];
  }

  addClick(features, x, y, { force = false } = {}) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (!force && this.isReady()) {
      const pred = this.predict(features);
      if (pred && Math.hypot(pred.x - x, pred.y - y) > 0.35) return false;
    }
    this.clicks.push({ features: [...features], x, y });
    evictPoseDiverse(this.clicks, MAX_CLICKS);
    return true;
  }

  fit() {
    const weighted = [];
    for (const s of this.anchors) weighted.push({ s, w: ANCHOR_WEIGHT });
    for (const s of this.headSamples) weighted.push({ s, w: HEAD_SAMPLE_WEIGHT });
    for (const s of this.clicks) weighted.push({ s, w: CLICK_WEIGHT });

    const model = solveRidge(weighted, this.headSamples.length >= 15);
    if (!model) return false;
    this.wx = model.wx;
    this.wy = model.wy;
    return true;
  }

  predict(features) {
    if (!this.isReady() || !isFeatureVector(features)) return null;
    return {
      x: clamp01(dot(this.wx, features)),
      y: clamp01(dot(this.wy, features)),
    };
  }

  evaluateError() {
    const all = [];
    for (const s of this.anchors) all.push({ s, w: ANCHOR_WEIGHT });
    for (const s of this.headSamples) all.push({ s, w: HEAD_SAMPLE_WEIGHT });
    if (all.length < 10) return null;

    const folds = 5;
    let absErrSum = 0;
    let sqErrSum = 0;
    let evaluated = 0;

    for (let fold = 0; fold < folds; fold++) {
      const train = [];
      const test = [];
      for (let i = 0; i < all.length; i++) {
        if (i % folds === fold) test.push(all[i]);
        else train.push(all[i]);
      }
      const model = solveRidge(train, this.headSamples.length >= 15);
      if (!model) continue;
      for (const { s } of test) {
        const px = clamp01(dot(model.wx, s.features));
        const py = clamp01(dot(model.wy, s.features));
        const dx = px - s.x;
        const dy = py - s.y;
        absErrSum += Math.abs(dx) + Math.abs(dy);
        sqErrSum += dx * dx + dy * dy;
        evaluated += 1;
      }
    }

    if (evaluated === 0) return null;
    return {
      mae: absErrSum / (2 * evaluated),
      rmse: Math.sqrt(sqErrSum / (2 * evaluated)),
      samples: evaluated,
    };
  }

  headCoverage() {
    const total = this.anchors.length + this.headSamples.length + this.clicks.length;
    if (total < 2) {
      return { yawSpan: 0, pitchSpan: 0, scaleSpan: 0, score: 0 };
    }

    let minYaw = Infinity;
    let maxYaw = -Infinity;
    let minPitch = Infinity;
    let maxPitch = -Infinity;
    let minScale = Infinity;
    let maxScale = -Infinity;

    const scan = (bucket) => {
      for (let i = 0; i < bucket.length; i++) {
        const f = bucket[i].features;
        const yaw = f[14];
        const pitch = f[15];
        const scale = f[17];
        if (yaw < minYaw) minYaw = yaw;
        if (yaw > maxYaw) maxYaw = yaw;
        if (pitch < minPitch) minPitch = pitch;
        if (pitch > maxPitch) maxPitch = pitch;
        if (scale < minScale) minScale = scale;
        if (scale > maxScale) maxScale = scale;
      }
    };
    scan(this.anchors);
    scan(this.headSamples);
    scan(this.clicks);

    const yawSpan = maxYaw - minYaw;
    const pitchSpan = maxPitch - minPitch;
    const scaleSpan = maxScale - minScale;
    const yawRatio = Math.min(1, yawSpan / TARGET_YAW_SPAN);
    const pitchRatio = Math.min(1, pitchSpan / TARGET_PITCH_SPAN);
    const scaleRatio = Math.min(1, scaleSpan / TARGET_SCALE_SPAN);
    const score = Math.round(((yawRatio + pitchRatio + scaleRatio) / 3) * 100);

    return { yawSpan, pitchSpan, scaleSpan, score };
  }

  isReady() {
    return isFeatureVector(this.wx) && isFeatureVector(this.wy);
  }

  sampleCount() {
    return this.anchors.length + this.headSamples.length + this.clicks.length;
  }

  serialize() {
    return {
      version: 4,
      dim: FEATURE_DIM,
      settings: { ...this.settings },
      anchors: cloneSamples(this.anchors),
      headSamples: cloneSamples(this.headSamples),
      clicks: cloneSamples(this.clicks),
      wx: this.wx ? [...this.wx] : null,
      wy: this.wy ? [...this.wy] : null,
    };
  }

  load(obj) {
    if (!obj || typeof obj !== "object") return false;
    if (obj.dim !== FEATURE_DIM) return false;
    if (!Array.isArray(obj.anchors) || !Array.isArray(obj.clicks)) return false;

    const headSamples = obj.headSamples === undefined ? [] : obj.headSamples;
    if (!Array.isArray(headSamples)) return false;

    if (
      !obj.anchors.every(isValidSample) ||
      !headSamples.every(isValidSample) ||
      !obj.clicks.every(isValidSample)
    ) {
      return false;
    }

    const weightsBothNull = obj.wx === null && obj.wy === null;
    const weightsBothValid = isFeatureVector(obj.wx) && isFeatureVector(obj.wy);
    if (!weightsBothNull && !weightsBothValid) return false;

    this.settings = { glassesMode: obj.settings?.glassesMode !== false };
    this.anchors = cloneSamples(obj.anchors.slice(-MAX_ANCHORS));
    this.headSamples = cloneSamples(headSamples.slice(-MAX_HEAD_SAMPLES));
    this.clicks = cloneSamples(obj.clicks.slice(-MAX_CLICKS));
    this.wx = obj.wx ? [...obj.wx] : null;
    this.wy = obj.wy ? [...obj.wy] : null;
    return true;
  }

  reset() {
    this.anchors = [];
    this.headSamples = [];
    this.clicks = [];
    this.wx = null;
    this.wy = null;
  }
}
