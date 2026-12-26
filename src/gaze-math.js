export const FEATURE_DIM = 27;

const ANCHOR_WEIGHT = 3.0;
const HEAD_SAMPLE_WEIGHT = 3.5;
const CLICK_WEIGHT = 1.0;

const MAX_ANCHORS = 180;
const MAX_HEAD_SAMPLES = 180;
const MAX_CLICKS = 100;

const MIN_WEIGHTED_COUNT_FULL_REG = 28;
const DEFAULT_LAMBDA = 0.015;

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

  const cx = (outer.x + inner.x) / 2;
  const cy = (outer.y + inner.y) / 2;

  let angle = Math.atan2(inner.y - outer.y, inner.x - outer.x);
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle < -Math.PI / 2) angle += Math.PI;

  const dx = iris.x - cx;
  const dy = iris.y - cy;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  return {
    cx,
    cy,
    x: (dx * cos - dy * sin) / w,
    y: (dx * sin + dy * cos) / w,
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

function headPose(matrix, landmarks, leftCenter, rightCenter, fx, fy, fs) {
  if (matrix && matrix.length >= 16) {
    const r10 = matrix[1];
    const r11 = matrix[5];
    const r02 = matrix[8];
    const r12 = matrix[9];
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

export function extractGazeFeatures(landmarks, matrix, blendshapes) {
  if (!landmarks || landmarks.length < 478) return null;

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

  const lx = left.x;
  const ly = left.y;
  const rx = right.x;
  const ry = right.y;
  const mx = (lx + rx) / 2;
  const my = (ly + ry) / 2;
  const { yaw, pitch, roll } = headPose(
    matrix,
    landmarks,
    { x: left.cx, y: left.cy },
    { x: right.cx, y: right.cy },
    fx,
    fy,
    fs,
  );

  const features = [
    1,
    lx,
    ly,
    rx,
    ry,
    mx,
    my,
    lx * lx,
    ly * ly,
    rx * rx,
    ry * ry,
    lx * ly,
    rx * ry,
    yaw,
    pitch,
    roll,
    fx,
    fy,
    fs,
    mx * fs,
    my * fs,
    yaw * fs,
    pitch * fs,
    mx * yaw,
    my * pitch,
    fx * fs,
    fy * fs,
  ];
  return features.every(Number.isFinite) ? features : null;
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

function isFeatureVector(vec) {
  return Array.isArray(vec) && vec.length === FEATURE_DIM && vec.every(Number.isFinite);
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
  return `${Math.round(features[13] / BIN_YAW)}:${Math.round(features[14] / BIN_PITCH)}:${Math.round(features[18] / BIN_SCALE)}`;
}

function evictPoseDiverse(bucket, maxSize) {
  while (bucket.length > maxSize) {
    const bins = new Map();
    for (let i = 0; i < bucket.length; i++) {
      const key = poseBinKey(bucket[i].features);
      const entry = bins.get(key);
      if (entry) {
        entry.count++;
      } else {
        bins.set(key, { count: 1, firstIdx: i });
      }
    }

    let evictIdx = 0;
    let maxCount = -1;
    for (const entry of bins.values()) {
      if (entry.count > maxCount || (entry.count === maxCount && entry.firstIdx < evictIdx)) {
        maxCount = entry.count;
        evictIdx = entry.firstIdx;
      }
    }
    bucket.splice(evictIdx, 1);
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

function regDiagWeight(index, sampleCount) {
  if (index === 0) return 0;
  const isHigherOrder = (index >= 7 && index <= 12) || index >= 19;
  if (isHigherOrder && sampleCount < MIN_WEIGHTED_COUNT_FULL_REG) return 2;
  return 1;
}

function solveRidge(weighted, lambda) {
  if (weighted.length < 4) return null;

  const A = Array.from({ length: FEATURE_DIM }, () => new Array(FEATURE_DIM).fill(0));
  const bx = new Array(FEATURE_DIM).fill(0);
  const by = new Array(FEATURE_DIM).fill(0);

  for (const { s, w } of weighted) {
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

  const count = weighted.length;
  for (let i = 0; i < FEATURE_DIM; i++) {
    A[i][i] += lambda * regDiagWeight(i, count);
    for (let j = 0; j < i; j++) {
      A[i][j] = A[j][i];
    }
  }

  const wx = solveLinear(A, bx);
  const wy = solveLinear(A, by);
  if (!wx || !wy) return null;
  return { wx, wy };
}

export class GazeCalibrator {
  constructor() {
    this.anchors = [];
    this.headSamples = [];
    this.clicks = [];
    this.wx = null;
    this.wy = null;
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

  addClick(features, x, y) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    this.clicks.push({ features: [...features], x, y });
    evictPoseDiverse(this.clicks, MAX_CLICKS);
    return true;
  }

  fit(lambda = DEFAULT_LAMBDA) {
    const weighted = [];
    for (const s of this.anchors) weighted.push({ s, w: ANCHOR_WEIGHT });
    for (const s of this.headSamples) weighted.push({ s, w: HEAD_SAMPLE_WEIGHT });
    for (const s of this.clicks) weighted.push({ s, w: CLICK_WEIGHT });

    const sol = solveRidge(weighted, lambda);
    if (!sol) return false;
    this.wx = sol.wx;
    this.wy = sol.wy;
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
    let sumErr = 0;
    let sumSq = 0;
    let evaluated = 0;

    for (let k = 0; k < folds; k++) {
      const train = [];
      const test = [];
      for (let i = 0; i < all.length; i++) {
        if (i % folds === k) test.push(all[i].s);
        else train.push(all[i]);
      }
      const sol = solveRidge(train, DEFAULT_LAMBDA);
      if (!sol) continue;

      for (const s of test) {
        const px = clamp01(dot(sol.wx, s.features));
        const py = clamp01(dot(sol.wy, s.features));
        const err = Math.hypot(px - s.x, py - s.y);
        sumErr += err;
        sumSq += err * err;
        evaluated++;
      }
    }

    if (evaluated === 0) return null;
    return {
      mae: sumErr / evaluated,
      rmse: Math.sqrt(sumSq / evaluated),
      samples: all.length,
    };
  }

  headCoverage() {
    const all = [...this.anchors, ...this.headSamples, ...this.clicks];
    if (all.length < 2) {
      return { yawSpan: 0, pitchSpan: 0, scaleSpan: 0, score: 0 };
    }

    let minYaw = Infinity;
    let maxYaw = -Infinity;
    let minPitch = Infinity;
    let maxPitch = -Infinity;
    let minScale = Infinity;
    let maxScale = -Infinity;

    for (const s of all) {
      const f = s.features;
      const yaw = f[13];
      const pitch = f[14];
      const scale = f[18];
      if (yaw < minYaw) minYaw = yaw;
      if (yaw > maxYaw) maxYaw = yaw;
      if (pitch < minPitch) minPitch = pitch;
      if (pitch > maxPitch) maxPitch = pitch;
      if (scale < minScale) minScale = scale;
      if (scale > maxScale) maxScale = scale;
    }

    const yawSpan = maxYaw - minYaw;
    const pitchSpan = maxPitch - minPitch;
    const scaleSpan = maxScale - minScale;
    const yawFrac = clamp01(yawSpan / TARGET_YAW_SPAN);
    const pitchFrac = clamp01(pitchSpan / TARGET_PITCH_SPAN);
    const scaleFrac = clamp01(scaleSpan / TARGET_SCALE_SPAN);
    const score = Math.round(((yawFrac + pitchFrac + scaleFrac) / 3) * 100);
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
      version: 2,
      dim: FEATURE_DIM,
      anchors: cloneSamples(this.anchors),
      headSamples: cloneSamples(this.headSamples),
      clicks: cloneSamples(this.clicks),
      wx: this.wx ? [...this.wx] : null,
      wy: this.wy ? [...this.wy] : null,
    };
  }

  load(obj) {
    if (!obj || typeof obj !== "object") return false;
    if (obj.dim !== undefined && obj.dim !== FEATURE_DIM) return false;
    if (!Array.isArray(obj.anchors) || !Array.isArray(obj.clicks)) return false;

    const rawHead = obj.headSamples === undefined ? [] : obj.headSamples;
    if (!Array.isArray(rawHead)) return false;

    if (
      !obj.anchors.every(isValidSample) ||
      !rawHead.every(isValidSample) ||
      !obj.clicks.every(isValidSample)
    ) {
      return false;
    }

    const weightsBothNull = obj.wx === null && obj.wy === null;
    const weightsBothValid = isFeatureVector(obj.wx) && isFeatureVector(obj.wy);
    if (!weightsBothNull && !weightsBothValid) return false;

    const nextAnchors = cloneSamples(obj.anchors.slice(-MAX_ANCHORS));
    const nextHead = cloneSamples(rawHead);
    evictPoseDiverse(nextHead, MAX_HEAD_SAMPLES);
    const nextClicks = cloneSamples(obj.clicks);
    evictPoseDiverse(nextClicks, MAX_CLICKS);

    this.anchors = nextAnchors;
    this.headSamples = nextHead;
    this.clicks = nextClicks;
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
