const hmrIgnoreTypes = new Set([
  "connected",
  "ping",
  "pong",
  "heartbeat",
  "keepalive",
  "still-ok",
  "sync",
]);

function isHmrUpdatePayload(buf) {
  if (!buf?.length) return false;
  let text = buf
    .subarray(0, buf.length <= 4096 ? buf.length : 512)
    .toString("utf8")
    .trim();
  if (!text) return false;
  if (
    text === "o" ||
    text === "h" ||
    /^(?:ping|pong|heartbeat|keepalive)$/i.test(text)
  )
    return false;
  if (text.startsWith("a[")) {
    try {
      const arr = JSON.parse(text.slice(1));
      if (Array.isArray(arr) && arr.length === 1 && typeof arr[0] === "string")
        text = arr[0].trim();
    } catch {}
  }
  if (!text) return false;
  if (text.startsWith("{") && buf.length <= 4096) {
    try {
      const msg = JSON.parse(text);
      const kind = String(msg?.type || msg?.event || msg?.action || "")
        .trim()
        .toLowerCase();
      if (hmrIgnoreTypes.has(kind)) return false;
    } catch {}
  }
  return true;
}

export function createHmrSniffer(onUpgrade, onUpdate) {
  let upgraded = false;
  let dead = false;
  let buf = Buffer.alloc(0);
  let skipRemaining = 0;
  const trim = (next) => {
    if (!next.length) return Buffer.alloc(0);
    // Copy tiny tails so idle sockets do not pin large TCP read slabs.
    if (next.length <= 64 && next.buffer.byteLength > 4096)
      return Buffer.from(next);
    return next;
  };
  const consumeFrames = () => {
    while (buf.length) {
      if (skipRemaining > 0) {
        if (buf.length <= skipRemaining) {
          skipRemaining -= buf.length;
          buf = Buffer.alloc(0);
          return;
        }
        buf = trim(buf.subarray(skipRemaining));
        skipRemaining = 0;
      }
      if (buf.length < 2) return;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (masked) {
        if (buf.length < offset + 4) return;
        offset += 4;
      }
      if (!Number.isFinite(len) || len > 8 * 1024 * 1024) {
        dead = true;
        buf = Buffer.alloc(0);
        return;
      }
      // Large frames only need a 512-byte prefix to classify; skip the rest in O(1) without O(N^2) buffering.
      const need = len > 4096 ? 512 : len;
      if (buf.length < offset + need) return;
      if (opcode === 0x1 || opcode === 0x2) {
        let payload = buf.subarray(offset, offset + need);
        if (masked) {
          const unmasked = Buffer.allocUnsafe(need);
          const maskOff = offset - 4;
          for (let i = 0; i < need; i++)
            unmasked[i] = payload[i] ^ buf[maskOff + (i & 3)];
          payload = unmasked;
        }
        if (isHmrUpdatePayload(payload)) onUpdate();
      }
      const total = offset + len;
      if (buf.length >= total) {
        buf = trim(buf.subarray(total));
      } else {
        skipRemaining = total - buf.length;
        buf = Buffer.alloc(0);
      }
    }
  };
  return (chunk) => {
    if (dead || !chunk?.length) return;
    if (upgraded && skipRemaining > 0 && !buf.length) {
      if (chunk.length <= skipRemaining) {
        skipRemaining -= chunk.length;
        return;
      }
      chunk = chunk.subarray(skipRemaining);
      skipRemaining = 0;
    }
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    if (!upgraded) {
      const end = buf.indexOf("\r\n\r\n");
      if (end < 0) {
        if (buf.length > 4096) {
          dead = true;
          buf = Buffer.alloc(0);
        }
        return;
      }
      const header = buf.subarray(0, end).toString("latin1");
      if (!/^HTTP\/1\.\d 101\b/.test(header)) {
        dead = true;
        buf = Buffer.alloc(0);
        return;
      }
      upgraded = true;
      buf = trim(buf.subarray(end + 4));
      onUpgrade();
    }
    if (buf.length) consumeFrames();
  };
}
