export const FEATURE_DIM = 20;

const ANCHOR_WEIGHT = 3.0;
const HEAD_SAMPLE_WEIGHT = 3.5;
const CLICK_WEIGHT = 1.0;

const MAX_ANCHORS = 180;
const MAX_HEAD_SAMPLES = 180;
const MAX_CLICKS = 100;

const HUBER_DELTA = 0.08;
const IRLS_ITERS = 3;

const PUPIL_CH_IDXS = [1, 2, 3, 4, 5, 6, 7, 8, 18, 19];
const HEAD_CH_IDXS = [12, 13, 14, 15, 16, 17];
const PUPIL_DIM = 14;
const VOR_LAMBDA = 0.08;
const VOR_PRIOR_LAMBDA = 0.35;

const PUPIL_SCALE_X = 5.0;
const PUPIL_SCALE_Y = 8.0;
const BLENDSHAPE_SCALE = 1.5;
const PATCH_CENTROID_SCALE = 2.0;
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
  // Anchor vertical reference mainly to eye corners (minor lower-lid weight) so
  // upper-eyelid droop when looking down does not cancel vertical pupil motion.
  const refY = 0.85 * cornerMidY + 0.15 * bottom.y;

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
  const tx = fx - 0.5;
  const ty = fy - 0.5;

  const readPatch = (p) =>
    p && typeof p === "object"
      ? {
          darkCx: Number.isFinite(p.darkCx) ? p.darkCx : 0,
          darkCy: Number.isFinite(p.darkCy) ? p.darkCy : 0,
        }
      : { darkCx: 0, darkCy: 0 };
  let pL = readPatch(quality?.eyeLeft);
  let pR = readPatch(quality?.eyeRight);
  if (glareLeft > 0.35 && glareRight < 0.15) pL = pR;
  else if (glareRight > 0.35 && glareLeft < 0.15) pR = pL;
  const mixPatch = (a, b) => (wSum > 0 ? (a * wl2 + b * wr2) / wSum : (a + b) / 2);
  const px = mixPatch(pL.darkCx, pR.darkCx) * PATCH_CENTROID_SCALE;
  const py = mixPatch(pL.darkCy, pR.darkCy) * PATCH_CENTROID_SCALE;

  // Pupil-first 20-dim vector: quadratic pupil terms (no exploding cubics),
  // full 6-DoF head pose + regularized translation (tx, ty), and eye-patch centroid.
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
    yaw,
    pitch,
    roll,
    sc,
    tx,
    ty,
    px,
    py,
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
  for (let i = 0; i < PUPIL_DIM; i++) sum += a[i] * b[i];
  return sum;
}

function isWeightVector(vec) {
  return Array.isArray(vec) && vec.length === PUPIL_DIM && vec.every(Number.isFinite);
}

function isValidVor(vor) {
  if (!vor || typeof vor !== "object") return false;
  if (!Array.isArray(vor.h0) || vor.h0.length !== HEAD_CH_IDXS.length || !vor.h0.every(Number.isFinite))
    return false;
  if (!Array.isArray(vor.C) || vor.C.length !== PUPIL_CH_IDXS.length) return false;
  return vor.C.every(
    (row) => Array.isArray(row) && row.length === HEAD_CH_IDXS.length && row.every(Number.isFinite),
  );
}

function cloneVor(vor) {
  if (!isValidVor(vor)) return null;
  return { h0: [...vor.h0], C: vor.C.map((r) => [...r]) };
}

function compensateToPupilVec(features, vor) {
  const p = new Array(PUPIL_CH_IDXS.length);
  for (let k = 0; k < PUPIL_CH_IDXS.length; k++) p[k] = features[PUPIL_CH_IDXS[k]];
  if (vor) {
    const dh = new Array(HEAD_CH_IDXS.length);
    for (let j = 0; j < HEAD_CH_IDXS.length; j++) dh[j] = features[HEAD_CH_IDXS[j]] - vor.h0[j];
    for (let k = 0; k < PUPIL_CH_IDXS.length; k++) {
      let shift = 0;
      const row = vor.C[k];
      for (let j = 0; j < HEAD_CH_IDXS.length; j++) shift += row[j] * dh[j];
      p[k] -= shift;
    }
  }
  const mx = p[4];
  const my = p[5];
  return [1, p[0], p[1], p[2], p[3], mx, my, p[6], p[7], mx * mx, my * my, mx * my, p[8], p[9]];
}

// Stage 1: fit VOR head-cancellation matrix dp ≈ C * dh strictly from fixation head-movement samples.
// The Stage-2 screen mapper NEVER receives head pose directly — head can never cheat as a pointer.
function fitVorModel(anchors, headSamples, priorVor = null) {
  const hDim = HEAD_CH_IDXS.length;
  const pDim = PUPIL_CH_IDXS.length;
  const ref = anchors.length ? anchors : headSamples;
  if (!ref.length) return null;

  const h0 = new Array(hDim).fill(0);
  for (let i = 0; i < ref.length; i++) {
    const f = ref[i].features;
    for (let j = 0; j < hDim; j++) h0[j] += f[HEAD_CH_IDXS[j]];
  }
  for (let j = 0; j < hDim; j++) h0[j] /= ref.length;

  const groups = new Map();
  for (let i = 0; i < headSamples.length; i++) {
    const s = headSamples[i];
    const key = Math.round(s.x * 100) + "," + Math.round(s.y * 100);
    let g = groups.get(key);
    if (!g) {
      g = [];
      groups.set(key, g);
    }
    g.push(s);
  }

  const dH = [];
  const dP = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const meanH = new Array(hDim).fill(0);
    const meanP = new Array(pDim).fill(0);
    for (let i = 0; i < g.length; i++) {
      const f = g[i].features;
      for (let j = 0; j < hDim; j++) meanH[j] += f[HEAD_CH_IDXS[j]];
      for (let k = 0; k < pDim; k++) meanP[k] += f[PUPIL_CH_IDXS[k]];
    }
    for (let j = 0; j < hDim; j++) meanH[j] /= g.length;
    for (let k = 0; k < pDim; k++) meanP[k] /= g.length;
    for (let i = 0; i < g.length; i++) {
      const f = g[i].features;
      const dh = new Array(hDim);
      const dp = new Array(pDim);
      for (let j = 0; j < hDim; j++) dh[j] = f[HEAD_CH_IDXS[j]] - meanH[j];
      for (let k = 0; k < pDim; k++) dp[k] = f[PUPIL_CH_IDXS[k]] - meanP[k];
      dH.push(dh);
      dP.push(dp);
    }
  }

  if (dH.length < 6) {
    return isValidVor(priorVor) ? { h0, C: priorVor.C.map((row) => [...row]) } : null;
  }

  const hasPrior = isValidVor(priorVor);
  const reg = VOR_LAMBDA + (hasPrior ? VOR_PRIOR_LAMBDA : 0);
  const A = Array.from({ length: hDim }, () => new Array(hDim).fill(0));
  for (let i = 0; i < dH.length; i++) {
    const dh = dH[i];
    for (let r = 0; r < hDim; r++) {
      for (let c = r; c < hDim; c++) A[r][c] += dh[r] * dh[c];
    }
  }
  for (let r = 0; r < hDim; r++) {
    A[r][r] += reg;
    for (let c = 0; c < r; c++) A[r][c] = A[c][r];
  }

  const C = [];
  for (let k = 0; k < pDim; k++) {
    const rhs = new Array(hDim).fill(0);
    for (let i = 0; i < dH.length; i++) {
      const dh = dH[i];
      const y = dP[i][k];
      for (let r = 0; r < hDim; r++) rhs[r] += dh[r] * y;
    }
    if (hasPrior) {
      for (let r = 0; r < hDim; r++) rhs[r] += VOR_PRIOR_LAMBDA * priorVor.C[k][r];
    }
    const row = solveLinear(A, rhs);
    if (!row) return hasPrior ? { h0, C: priorVor.C.map((r) => [...r]) } : null;
    C.push(row.map((v) => (v < -4 ? -4 : v > 4 ? 4 : v)));
  }
  return { h0, C };
}

function poseBinKey(features) {
  const yb = Math.floor(features[12] / BIN_YAW);
  const pb = Math.floor(features[13] / BIN_PITCH);
  const sb = Math.floor(features[15] / BIN_SCALE);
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

// Stage-2 pure-pupil regularization (zero head pose terms in the screen mapper).
function regDiagonal() {
  return [
    0,     // 0: bias
    0.008, // 1: lx'
    0.008, // 2: ly'
    0.008, // 3: rx'
    0.008, // 4: ry'
    0.008, // 5: mx'
    0.008, // 6: my'
    0.008, // 7: bx'
    0.008, // 8: by'
    0.08,  // 9: mx'^2
    0.08,  // 10: my'^2
    0.08,  // 11: mx'*my'
    0.035, // 12: px' (eye-patch dark centroid x)
    0.035, // 13: py' (eye-patch dark centroid y)
  ];
}

// Prior-Regularized Ridge strengths pulling glasses pure-pupil weights toward bare baseline.
function priorDiagonal() {
  return [
    0,     // 0: bias adapts freely to lens prism offset
    0.04,  // 1: lx'
    0.04,  // 2: ly'
    0.04,  // 3: rx'
    0.04,  // 4: ry'
    0.04,  // 5: mx'
    0.04,  // 6: my'
    0.04,  // 7: bx'
    0.04,  // 8: by'
    0.08,  // 9: mx'^2
    0.08,  // 10: my'^2
    0.08,  // 11: mx'*my'
    0.015, // 12: px' adapts freely behind lens
    0.015, // 13: py'
  ];
}

function solveRidgeOnce(weighted, scales, diag, prior = null) {
  const A = Array.from({ length: PUPIL_DIM }, () => new Array(PUPIL_DIM).fill(0));
  const bx = new Array(PUPIL_DIM).fill(0);
  const by = new Array(PUPIL_DIM).fill(0);

  for (let idx = 0; idx < weighted.length; idx++) {
    const { s, w: baseW } = weighted[idx];
    const w = baseW * scales[idx];
    const f = s.pv;
    for (let i = 0; i < PUPIL_DIM; i++) {
      const wf = w * f[i];
      bx[i] += wf * s.x;
      by[i] += wf * s.y;
      for (let j = i; j < PUPIL_DIM; j++) {
        A[i][j] += wf * f[j];
      }
    }
  }

  const pDiag = prior && isWeightVector(prior.wx) && isWeightVector(prior.wy) ? priorDiagonal() : null;
  for (let i = 0; i < PUPIL_DIM; i++) {
    A[i][i] += diag[i];
    if (pDiag) {
      const pl = pDiag[i];
      if (pl > 0) {
        A[i][i] += pl;
        bx[i] += pl * prior.wx[i];
        by[i] += pl * prior.wy[i];
      }
    }
    for (let j = 0; j < i; j++) {
      A[i][j] = A[j][i];
    }
  }

  const wx = solveLinear(A, bx);
  const wy = solveLinear(A, by);
  if (!wx || !wy) return null;
  return { wx, wy };
}

function solveRidge(weighted, prior = null) {
  if (weighted.length < 4) return null;
  const diag = regDiagonal();
  let scales = new Array(weighted.length).fill(1);
  let model = null;

  for (let iter = 0; iter < IRLS_ITERS; iter++) {
    const next = solveRidgeOnce(weighted, scales, diag, prior);
    if (!next) return model;
    model = next;
    if (iter + 1 >= IRLS_ITERS) break;
    scales = new Array(weighted.length);
    for (let idx = 0; idx < weighted.length; idx++) {
      const s = weighted[idx].s;
      const r = Math.hypot(dot(model.wx, s.pv) - s.x, dot(model.wy, s.pv) - s.y);
      scales[idx] = r <= HUBER_DELTA ? 1 : HUBER_DELTA / r;
    }
  }
  return model;
}

function emptySlot() {
  return { anchors: [], headSamples: [], clicks: [], wx: null, wy: null, vor: null, usesPrior: false };
}

function isSlotReady(slot) {
  return Boolean(slot && isWeightVector(slot.wx) && isWeightVector(slot.wy));
}

function serializeSlot(slot) {
  return {
    anchors: cloneSamples(slot.anchors),
    headSamples: cloneSamples(slot.headSamples),
    clicks: cloneSamples(slot.clicks),
    wx: slot.wx ? [...slot.wx] : null,
    wy: slot.wy ? [...slot.wy] : null,
    vor: cloneVor(slot.vor),
    usesPrior: Boolean(slot.usesPrior),
  };
}

function parseSlot(obj) {
  if (!obj || typeof obj !== "object") return null;
  if (!Array.isArray(obj.anchors) || !Array.isArray(obj.clicks)) return null;
  const headSamples = obj.headSamples === undefined ? [] : obj.headSamples;
  if (!Array.isArray(headSamples)) return null;
  if (
    !obj.anchors.every(isValidSample) ||
    !headSamples.every(isValidSample) ||
    !obj.clicks.every(isValidSample)
  ) {
    return null;
  }
  const weightsBothNull = obj.wx === null && obj.wy === null;
  const weightsBothValid = isWeightVector(obj.wx) && isWeightVector(obj.wy);
  if (!weightsBothNull && !weightsBothValid) return null;
  if (obj.vor !== null && obj.vor !== undefined && !isValidVor(obj.vor)) return null;
  return {
    anchors: cloneSamples(obj.anchors.slice(-MAX_ANCHORS)),
    headSamples: cloneSamples(headSamples.slice(-MAX_HEAD_SAMPLES)),
    clicks: cloneSamples(obj.clicks.slice(-MAX_CLICKS)),
    wx: obj.wx ? [...obj.wx] : null,
    wy: obj.wy ? [...obj.wy] : null,
    vor: cloneVor(obj.vor),
    usesPrior: Boolean(obj.usesPrior),
  };
}

export class GazeCalibrator {
  constructor() {
    this.settings = { glassesMode: true };
    this.profiles = {
      glasses: emptySlot(),
      bare: emptySlot(),
    };
  }

  activeProfileKey() {
    return this.settings.glassesMode ? "glasses" : "bare";
  }

  _slot() {
    return this.profiles[this.activeProfileKey()];
  }

  _predictSlot() {
    const active = this._slot();
    if (isSlotReady(active)) return active;
    const alt = this.profiles[this.settings.glassesMode ? "bare" : "glasses"];
    return isSlotReady(alt) ? alt : null;
  }

  _priorForActive() {
    if (this.activeProfileKey() !== "glasses") return null;
    const bare = this.profiles.bare;
    return isSlotReady(bare) ? { wx: bare.wx, wy: bare.wy } : null;
  }

  get anchors() {
    return this._slot().anchors;
  }
  set anchors(v) {
    this._slot().anchors = v;
  }

  get headSamples() {
    return this._slot().headSamples;
  }
  set headSamples(v) {
    this._slot().headSamples = v;
  }

  get clicks() {
    return this._slot().clicks;
  }
  set clicks(v) {
    this._slot().clicks = v;
  }

  get wx() {
    return this._slot().wx;
  }
  set wx(v) {
    this._slot().wx = v;
  }

  get wy() {
    return this._slot().wy;
  }
  set wy(v) {
    this._slot().wy = v;
  }

  hasProfile(key) {
    return key === "glasses" || key === "bare" ? isSlotReady(this.profiles[key]) : false;
  }

  isActiveReady() {
    return isSlotReady(this._slot());
  }

  profileSummary() {
    return {
      active: this.activeProfileKey(),
      hasBare: isSlotReady(this.profiles.bare),
      hasGlasses: isSlotReady(this.profiles.glasses),
      glassesAdaptedFromBare: Boolean(
        isSlotReady(this.profiles.glasses) &&
          isSlotReady(this.profiles.bare) &&
          this.profiles.glasses.usesPrior,
      ),
    };
  }

  setSettings(partial) {
    if (!partial || typeof partial !== "object") return;
    if (typeof partial.glassesMode === "boolean") {
      this.settings.glassesMode = partial.glassesMode;
    }
  }

  setAnchors(samples) {
    this._slot().anchors = Array.isArray(samples)
      ? samples
          .filter(isValidSample)
          .slice(-MAX_ANCHORS)
          .map((s) => ({ features: [...s.features], x: s.x, y: s.y }))
      : [];
  }

  addAnchor(features, x, y) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const slot = this._slot();
    slot.anchors.push({ features: [...features], x, y });
    while (slot.anchors.length > MAX_ANCHORS) slot.anchors.shift();
    return true;
  }

  addHeadSample(features, x, y) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const slot = this._slot();
    slot.headSamples.push({ features: [...features], x, y });
    evictPoseDiverse(slot.headSamples, MAX_HEAD_SAMPLES);
    return true;
  }

  clearHeadSamples() {
    this._slot().headSamples = [];
  }

  addClick(features, x, y, { force = false } = {}) {
    if (!isFeatureVector(features) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (!force && this.isReady()) {
      const pred = this.predict(features);
      if (pred && Math.hypot(pred.x - x, pred.y - y) > 0.35) return false;
    }
    const slot = this._slot();
    slot.clicks.push({ features: [...features], x, y });
    evictPoseDiverse(slot.clicks, MAX_CLICKS);
    return true;
  }

  fit() {
    const slot = this._slot();
    const prior = this._priorForActive();
    const priorVor =
      this.activeProfileKey() === "glasses" && isSlotReady(this.profiles.bare)
        ? this.profiles.bare.vor
        : null;
    const vor = fitVorModel(slot.anchors, slot.headSamples, priorVor);
    const weighted = [];
    for (const s of slot.anchors)
      weighted.push({ s: { pv: compensateToPupilVec(s.features, vor), x: s.x, y: s.y }, w: ANCHOR_WEIGHT });
    for (const s of slot.headSamples)
      weighted.push({ s: { pv: compensateToPupilVec(s.features, vor), x: s.x, y: s.y }, w: HEAD_SAMPLE_WEIGHT });
    for (const s of slot.clicks)
      weighted.push({ s: { pv: compensateToPupilVec(s.features, vor), x: s.x, y: s.y }, w: CLICK_WEIGHT });

    const model = solveRidge(weighted, prior);
    if (!model) return false;
    slot.wx = model.wx;
    slot.wy = model.wy;
    slot.vor = vor;
    slot.usesPrior = Boolean(prior);
    return true;
  }

  predict(features) {
    const slot = this._predictSlot();
    if (!slot || !isFeatureVector(features)) return null;
    const pv = compensateToPupilVec(features, slot.vor);
    return {
      x: clamp01(dot(slot.wx, pv)),
      y: clamp01(dot(slot.wy, pv)),
    };
  }

  evaluateError() {
    const slot = this._predictSlot() || this._slot();
    const all = [];
    for (const s of slot.anchors) all.push({ s, w: ANCHOR_WEIGHT, isHead: false });
    for (const s of slot.headSamples) all.push({ s, w: HEAD_SAMPLE_WEIGHT, isHead: true });
    if (all.length < 10) return null;

    const useBarePrior = slot === this.profiles.glasses && isSlotReady(this.profiles.bare);
    const prior = useBarePrior ? { wx: this.profiles.bare.wx, wy: this.profiles.bare.wy } : null;
    const priorVor = useBarePrior ? this.profiles.bare.vor : null;
    const folds = 5;
    let absErrSum = 0;
    let sqErrSum = 0;
    let evaluated = 0;

    for (let fold = 0; fold < folds; fold++) {
      const trainAnchors = [];
      const trainHeads = [];
      const trainAll = [];
      const test = [];
      for (let i = 0; i < all.length; i++) {
        if (i % folds === fold) test.push(all[i]);
        else {
          trainAll.push(all[i]);
          if (all[i].isHead) trainHeads.push(all[i].s);
          else trainAnchors.push(all[i].s);
        }
      }
      const vor = fitVorModel(trainAnchors, trainHeads, priorVor);
      const weighted = trainAll.map(({ s, w }) => ({
        s: { pv: compensateToPupilVec(s.features, vor), x: s.x, y: s.y },
        w,
      }));
      const model = solveRidge(weighted, prior);
      if (!model) continue;
      for (const { s } of test) {
        const pv = compensateToPupilVec(s.features, vor);
        const px = clamp01(dot(model.wx, pv));
        const py = clamp01(dot(model.wy, pv));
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
    const slot = this._predictSlot() || this._slot();
    const total = slot.anchors.length + slot.headSamples.length + slot.clicks.length;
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
        const yaw = f[12];
        const pitch = f[13];
        const scale = f[15];
        if (yaw < minYaw) minYaw = yaw;
        if (yaw > maxYaw) maxYaw = yaw;
        if (pitch < minPitch) minPitch = pitch;
        if (pitch > maxPitch) maxPitch = pitch;
        if (scale < minScale) minScale = scale;
        if (scale > maxScale) maxScale = scale;
      }
    };
    scan(slot.anchors);
    scan(slot.headSamples);
    scan(slot.clicks);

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
    return this._predictSlot() !== null;
  }

  sampleCount() {
    const slot = this._slot();
    return slot.anchors.length + slot.headSamples.length + slot.clicks.length;
  }

  serialize() {
    const active = serializeSlot(this._slot());
    return {
      version: 6,
      dim: FEATURE_DIM,
      pupilDim: PUPIL_DIM,
      settings: { ...this.settings },
      profiles: {
        glasses: serializeSlot(this.profiles.glasses),
        bare: serializeSlot(this.profiles.bare),
      },
      anchors: active.anchors,
      headSamples: active.headSamples,
      clicks: active.clicks,
      wx: active.wx,
      wy: active.wy,
      vor: active.vor,
    };
  }

  load(obj) {
    if (!obj || typeof obj !== "object") return false;
    if (obj.version !== 6 || obj.dim !== FEATURE_DIM) return false;

    const glassesMode = obj.settings?.glassesMode !== false;

    if (obj.profiles && typeof obj.profiles === "object") {
      const gSlot = obj.profiles.glasses ? parseSlot(obj.profiles.glasses) : emptySlot();
      const bSlot = obj.profiles.bare ? parseSlot(obj.profiles.bare) : emptySlot();
      if (!gSlot || !bSlot) return false;
      this.settings = { glassesMode };
      this.profiles = { glasses: gSlot, bare: bSlot };
      return true;
    }

    const parsed = parseSlot(obj);
    if (!parsed) return false;
    this.settings = { glassesMode };
    this.profiles = { glasses: emptySlot(), bare: emptySlot() };
    this.profiles[glassesMode ? "glasses" : "bare"] = parsed;
    return true;
  }

  reset(all = false) {
    if (all) {
      this.profiles = { glasses: emptySlot(), bare: emptySlot() };
      return;
    }
    this.profiles[this.activeProfileKey()] = emptySlot();
  }
}
