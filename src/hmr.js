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
  const consumeFrames = () => {
    while (buf.length >= 2) {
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
      if (buf.length < offset + len) return;
      if (opcode === 0x1 || opcode === 0x2) {
        let payload = buf.subarray(offset, offset + len);
        if (masked) {
          const sampleLen = Math.min(len, 4096);
          const unmasked = Buffer.allocUnsafe(sampleLen);
          const maskOff = offset - 4;
          for (let i = 0; i < sampleLen; i++)
            unmasked[i] = payload[i] ^ buf[maskOff + (i & 3)];
          payload = unmasked;
        }
        if (isHmrUpdatePayload(payload)) onUpdate();
      }
      buf = buf.subarray(offset + len);
    }
  };
  return (chunk) => {
    if (dead || !chunk?.length) return;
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
      buf = buf.subarray(end + 4);
      onUpgrade();
    }
    if (buf.length) consumeFrames();
  };
}
