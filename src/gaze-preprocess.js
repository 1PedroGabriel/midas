const LEFT_EYE_IDXS = [33, 133, 159, 145];
const RIGHT_EYE_IDXS = [263, 362, 386, 374];

const DEFAULT_OPTS = {
  glareLuma: 210,
  glareChroma: 42,
  stretchStrength: 0.65,
  gamma: 1.18,
  sharpenAmount: 0.35,
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v) {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

function softKnee(v) {
  return v > 175 ? 175 + (v - 175) * 0.25 : v;
}

export function preprocessEyeRoiPixels(rgba, width, height, opts = {}) {
  const zeroAppearance = {
    glareRatio: 0,
    clippedPixels: 0,
    contrastRange: 0,
    darkCx: 0,
    darkCy: 0,
    leftRightDiff: 0,
    topBottomDiff: 0,
  };
  if (!rgba || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return zeroAppearance;
  }
  const pixelCount = width * height;
  if (rgba.length < pixelCount * 4) {
    return zeroAppearance;
  }

  const glareLuma = opts.glareLuma ?? DEFAULT_OPTS.glareLuma;
  const glareChroma = opts.glareChroma ?? DEFAULT_OPTS.glareChroma;
  const stretchStrength = opts.stretchStrength ?? DEFAULT_OPTS.stretchStrength;
  const gamma = opts.gamma ?? DEFAULT_OPTS.gamma;
  const sharpenAmount = opts.sharpenAmount ?? DEFAULT_OPTS.sharpenAmount;

  // Step 1: Specular glare detection & 5x5 neighborhood inpainting from immutable copy
  const srcRgb = new Uint8Array(pixelCount * 3);
  const glareMask = new Uint8Array(pixelCount);
  let glareCount = 0;

  for (let p = 0; p < pixelCount; p++) {
    const o4 = p * 4;
    const o3 = p * 3;
    const r = rgba[o4];
    const g = rgba[o4 + 1];
    const b = rgba[o4 + 2];
    srcRgb[o3] = r;
    srcRgb[o3 + 1] = g;
    srcRgb[o3 + 2] = b;

    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const chroma = maxC - minC;

    if (luma >= glareLuma && chroma <= glareChroma) {
      glareMask[p] = 1;
      glareCount++;
    }
  }

  if (glareCount > 0) {
    for (let y = 0; y < height; y++) {
      const yMin = y > 2 ? y - 2 : 0;
      const yMax = y + 2 < height ? y + 2 : height - 1;
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (!glareMask[p]) continue;

        const xMin = x > 2 ? x - 2 : 0;
        const xMax = x + 2 < width ? x + 2 : width - 1;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let count = 0;

        for (let ny = yMin; ny <= yMax; ny++) {
          const rowOff = ny * width;
          for (let nx = xMin; nx <= xMax; nx++) {
            const np = rowOff + nx;
            if (glareMask[np]) continue;
            const no3 = np * 3;
            sr += srcRgb[no3];
            sg += srcRgb[no3 + 1];
            sb += srcRgb[no3 + 2];
            count++;
          }
        }

        const o4 = p * 4;
        if (count > 0) {
          rgba[o4] = clampByte(sr / count);
          rgba[o4 + 1] = clampByte(sg / count);
          rgba[o4 + 2] = clampByte(sb / count);
        } else {
          const o3 = p * 3;
          rgba[o4] = clampByte(softKnee(srcRgb[o3]));
          rgba[o4 + 1] = clampByte(softKnee(srcRgb[o3 + 1]));
          rgba[o4 + 2] = clampByte(softKnee(srcRgb[o3 + 2]));
        }
      }
    }
  }

  const glareRatio = glareCount / pixelCount;

  // Step 2: Veiling-glare black-level restoration & iris contrast enhancement
  const hist = new Uint32Array(256);
  const useAllPixels = glareRatio >= 0.98;
  let histTotal = 0;

  for (let p = 0; p < pixelCount; p++) {
    if (!useAllPixels && glareMask[p]) continue;
    const o4 = p * 4;
    const l = clampByte(0.299 * rgba[o4] + 0.587 * rgba[o4 + 1] + 0.114 * rgba[o4 + 2]);
    hist[l]++;
    histTotal++;
  }

  let p05 = 0;
  let p95 = 255;
  if (histTotal > 0) {
    const t05 = histTotal * 0.05;
    const t95 = histTotal * 0.95;
    let acc = 0;
    let found05 = false;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (!found05 && acc >= t05) {
        p05 = i;
        found05 = true;
      }
      if (acc >= t95) {
        p95 = i;
        break;
      }
    }
  }

  const contrastRange = Math.max(0, p95 - p05);
  if (contrastRange >= 12) {
    const invRange = 1 / contrastRange;
    for (let p = 0; p < pixelCount; p++) {
      const o4 = p * 4;
      const r = rgba[o4];
      const g = rgba[o4 + 1];
      const b = rgba[o4 + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      const s = clamp01((l - p05) * invRange);
      const mapped = 8 + Math.pow(s, gamma) * 237;
      const targetL = l + (mapped - l) * stretchStrength;
      const delta = targetL - l;

      rgba[o4] = clampByte(r + delta);
      rgba[o4 + 1] = clampByte(g + delta);
      rgba[o4 + 2] = clampByte(b + delta);
    }
  }

  // Step 3: Gentle 3x3 luminance unsharp mask
  if (sharpenAmount > 0 && width >= 3 && height >= 3) {
    const lumaBuf = new Float32Array(pixelCount);
    for (let p = 0; p < pixelCount; p++) {
      const o4 = p * 4;
      lumaBuf[p] = 0.299 * rgba[o4] + 0.587 * rgba[o4 + 1] + 0.114 * rgba[o4 + 2];
    }

    for (let y = 1; y < height - 1; y++) {
      const rowOff = y * width;
      for (let x = 1; x < width - 1; x++) {
        const p = rowOff + x;
        const l = lumaBuf[p];
        const avgNeighbors =
          (lumaBuf[p - width] + lumaBuf[p + width] + lumaBuf[p - 1] + lumaBuf[p + 1]) * 0.25;
        const adj = (l - avgNeighbors) * sharpenAmount;
        const o4 = p * 4;

        rgba[o4] = clampByte(rgba[o4] + adj);
        rgba[o4 + 1] = clampByte(rgba[o4 + 1] + adj);
        rgba[o4 + 2] = clampByte(rgba[o4 + 2] + adj);
      }
    }
  }

  // Step 4: Glare-resistant eye-patch appearance metrics (dark pupil centroid + luminance gradients)
  const ix0 = Math.floor(width * 0.15);
  const ix1 = Math.max(ix0 + 1, Math.ceil(width * 0.85));
  const iy0 = Math.floor(height * 0.18);
  const iy1 = Math.max(iy0 + 1, Math.ceil(height * 0.82));
  const cx = (ix0 + ix1 - 1) * 0.5;
  const cy = (iy0 + iy1 - 1) * 0.5;
  const halfW = Math.max(1, (ix1 - ix0) * 0.5);
  const halfH = Math.max(1, (iy1 - iy0) * 0.5);

  let sumW = 0,
    sumWx = 0,
    sumWy = 0;
  let lSum = 0,
    lCnt = 0,
    rSum = 0,
    rCnt = 0;
  let tSum = 0,
    tCnt = 0,
    bSum = 0,
    bCnt = 0;

  for (let y = iy0; y < iy1; y++) {
    const rowOff = y * width;
    const ny = Math.max(-1, Math.min(1, (y - cy) / halfH));
    for (let x = ix0; x < ix1; x++) {
      const p = rowOff + x;
      if (glareMask[p]) continue;
      const nx = Math.max(-1, Math.min(1, (x - cx) / halfW));
      const o4 = p * 4;
      const l = (0.299 * rgba[o4] + 0.587 * rgba[o4 + 1] + 0.114 * rgba[o4 + 2]) / 255;
      const inv = 1 - l;
      const d = inv * inv * inv;
      sumW += d;
      sumWx += d * nx;
      sumWy += d * ny;
      if (nx < 0) {
        lSum += l;
        lCnt++;
      } else {
        rSum += l;
        rCnt++;
      }
      if (ny < 0) {
        tSum += l;
        tCnt++;
      } else {
        bSum += l;
        bCnt++;
      }
    }
  }

  const clampSigned = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  const darkCx = sumW > 1e-6 ? clampSigned(sumWx / sumW) : 0;
  const darkCy = sumW > 1e-6 ? clampSigned(sumWy / sumW) : 0;
  const leftRightDiff = lCnt > 0 && rCnt > 0 ? clampSigned(rSum / rCnt - lSum / lCnt) : 0;
  const topBottomDiff = tCnt > 0 && bCnt > 0 ? clampSigned(bSum / bCnt - tSum / tCnt) : 0;

  return {
    glareRatio,
    clippedPixels: glareCount,
    contrastRange,
    darkCx,
    darkCy,
    leftRightDiff,
    topBottomDiff,
  };
}

function computeEyeRect(landmarks, indices, width, height) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < indices.length; i++) {
    const pt = landmarks[indices[i]];
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null;
    const px = pt.x * width;
    const py = pt.y * height;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  const bw = maxX - minX;
  const bh = maxY - minY;
  const padX = bw * 0.45;
  const padY = bh * 0.95;

  let x0 = Math.floor(minX - padX);
  let x1 = Math.ceil(maxX + padX);
  let y0 = Math.floor(minY - padY);
  let y1 = Math.ceil(maxY + padY);

  if (x1 - x0 < 12 && width >= 12) {
    const cx = (x0 + x1) / 2;
    x0 = Math.round(cx - 6);
    x1 = x0 + 12;
  }
  if (y1 - y0 < 12 && height >= 12) {
    const cy = (y0 + y1) / 2;
    y0 = Math.round(cy - 6);
    y1 = y0 + 12;
  }

  if (x0 < 0) {
    x1 = Math.min(width, x1 - x0);
    x0 = 0;
  } else if (x1 > width) {
    x0 = Math.max(0, x0 - (x1 - width));
    x1 = width;
  }

  if (y0 < 0) {
    y1 = Math.min(height, y1 - y0);
    y0 = 0;
  } else if (y1 > height) {
    y0 = Math.max(0, y0 - (y1 - height));
    y1 = height;
  }

  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return null;
  return { x: x0, y: y0, w, h };
}

export class GazeFramePreprocessor {
  constructor() {
    this._canvas = null;
    this._ctx = null;
    this._lastLeft = null;
    this._lastRight = null;
  }

  _ensureCanvas(width, height) {
    if (!this._canvas) {
      if (typeof document === "undefined") return false;
      this._canvas = document.createElement("canvas");
      this._ctx = this._canvas.getContext("2d", { willReadFrequently: true });
      if (!this._ctx) {
        this._canvas = null;
        return false;
      }
    }
    if (this._canvas.width !== width || this._canvas.height !== height) {
      this._canvas.width = width;
      this._canvas.height = height;
    }
    return true;
  }

  _processRect(rect) {
    const img = this._ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
    const stats = preprocessEyeRoiPixels(img.data, rect.w, rect.h);
    this._ctx.putImageData(img, rect.x, rect.y);
    return stats;
  }

  process(video, lastLandmarks, { glassesMode = false } = {}) {
    if (!glassesMode || !video?.videoWidth || !video?.videoHeight) {
      return {
        source: video,
        glareLeft: 0,
        glareRight: 0,
        glareRatio: 0,
        preprocessed: false,
        eyeLeft: null,
        eyeRight: null,
      };
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!this._ensureCanvas(vw, vh)) {
      return {
        source: video,
        glareLeft: 0,
        glareRight: 0,
        glareRatio: 0,
        preprocessed: false,
        eyeLeft: null,
        eyeRight: null,
      };
    }

    this._ctx.drawImage(video, 0, 0, vw, vh);

    if (lastLandmarks?.length >= 478) {
      const leftRect = computeEyeRect(lastLandmarks, LEFT_EYE_IDXS, vw, vh);
      const rightRect = computeEyeRect(lastLandmarks, RIGHT_EYE_IDXS, vw, vh);
      const leftStats = leftRect ? this._processRect(leftRect) : null;
      const rightStats = rightRect ? this._processRect(rightRect) : null;
      const glareLeft = leftStats ? leftStats.glareRatio : 0;
      const glareRight = rightStats ? rightStats.glareRatio : 0;

      this._lastLeft = leftRect;
      this._lastRight = rightRect;

      return {
        source: this._canvas,
        glareLeft,
        glareRight,
        glareRatio: (glareLeft + glareRight) / 2,
        preprocessed: true,
        eyeLeft: leftStats
          ? {
              darkCx: leftStats.darkCx,
              darkCy: leftStats.darkCy,
              leftRightDiff: leftStats.leftRightDiff,
              topBottomDiff: leftStats.topBottomDiff,
            }
          : null,
        eyeRight: rightStats
          ? {
              darkCx: rightStats.darkCx,
              darkCy: rightStats.darkCy,
              leftRightDiff: rightStats.leftRightDiff,
              topBottomDiff: rightStats.topBottomDiff,
            }
          : null,
      };
    }

    const bx = Math.max(0, Math.floor(vw * 0.25));
    const by = Math.max(0, Math.floor(vh * 0.2));
    const bw = Math.max(1, Math.min(vw - bx, Math.ceil(vw * 0.5)));
    const bh = Math.max(1, Math.min(vh - by, Math.ceil(vh * 0.45)));
    const stats = this._processRect({ x: bx, y: by, w: bw, h: bh });

    this._lastLeft = null;
    this._lastRight = null;

    return {
      source: this._canvas,
      glareLeft: stats.glareRatio,
      glareRight: stats.glareRatio,
      glareRatio: stats.glareRatio,
      preprocessed: true,
      eyeLeft: null,
      eyeRight: null,
    };
  }

  drawEyePreview(targetCanvas) {
    if (!this._canvas || !targetCanvas || !this._lastLeft || !this._lastRight) return;
    const tctx = targetCanvas.getContext("2d");
    if (!tctx) return;

    const tw = targetCanvas.width;
    const th = targetCanvas.height;
    if (tw <= 2 || th <= 0) return;

    const divider = 2;
    const halfW = (tw - divider) / 2;

    tctx.save();
    tctx.clearRect(0, 0, tw, th);

    tctx.save();
    tctx.translate(halfW, 0);
    tctx.scale(-1, 1);
    tctx.drawImage(
      this._canvas,
      this._lastLeft.x,
      this._lastLeft.y,
      this._lastLeft.w,
      this._lastLeft.h,
      0,
      0,
      halfW,
      th,
    );
    tctx.restore();

    tctx.save();
    tctx.translate(tw, 0);
    tctx.scale(-1, 1);
    tctx.drawImage(
      this._canvas,
      this._lastRight.x,
      this._lastRight.y,
      this._lastRight.w,
      this._lastRight.h,
      0,
      0,
      halfW,
      th,
    );
    tctx.restore();

    tctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    tctx.fillRect(halfW, 0, divider, th);
    tctx.restore();
  }

  reset() {
    this._lastLeft = null;
    this._lastRight = null;
  }
}
