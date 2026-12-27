// Proxy sits on http://127.0.0.1:<port>, so cookies scoped to localhost/tunnel domains would be dropped.
export function rewriteCookie(value) {
  const name = String(value).split("=", 1)[0].trim();
  const keepSecure = /^__(?:host|secure)-/i.test(name);
  let strippedSecure = false;
  const parts = String(value)
    .split(";")
    .filter((part, i) => {
      if (i === 0) return true;
      const attr = part.trim().toLowerCase();
      if (attr.startsWith("domain=")) return false;
      if (!keepSecure && attr === "secure") {
        strippedSecure = true;
        return false;
      }
      return true;
    });
  // Browsers silently reject SameSite=None cookies over plain HTTP once Secure is stripped.
  if (strippedSecure) {
    return parts
      .map((part, i) =>
        i > 0 && /^samesite\s*=\s*none$/i.test(part.trim())
          ? " SameSite=Lax"
          : part,
      )
      .join(";");
  }
  return parts.join(";");
}
// Keep the app's CSP intact while allowing Midas's own same-origin overlay on http://127.0.0.1.
function adaptCspPolicy(policy) {
  const dirs = policy
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);
  const findNonce = (re) =>
    dirs.find((d) => re.test(d))?.match(/'nonce-([A-Za-z0-9+/=_-]+)'/i)?.[1] ||
    "";
  const nonce =
    findNonce(/^script-src-elem\b/i) ||
    findNonce(/^script-src\b/i) ||
    findNonce(/^default-src\b/i);
  const allow = (dir, tokens) => {
    let out = dir.replace(/\s+'none'(?=\s|$)/gi, "");
    for (const token of tokens)
      if (!out.toLowerCase().includes(token)) out += " " + token;
    return out;
  };
  let hasScript = false,
    hasStyle = false,
    hasConnect = false,
    defaultDir = "";
  const out = [];
  for (let d of dirs) {
    if (/^upgrade-insecure-requests\b/i.test(d)) continue;
    if (/^default-src\b/i.test(d)) defaultDir = d;
    if (/^script-src(?:-elem)?\b/i.test(d)) {
      hasScript = true;
      if (!nonce) d = allow(d, ["'self'"]);
    } else if (/^connect-src\b/i.test(d)) {
      hasConnect = true;
      d = allow(d, ["'self'"]);
    } else if (/^style-src(?:-elem)?\b/i.test(d)) {
      hasStyle = true;
      d = allow(d, ["'self'", "'unsafe-inline'"]);
    }
    out.push(d);
  }
  if (defaultDir) {
    const low = defaultDir.toLowerCase();
    const base = defaultDir.replace(/^default-src\b/i, "").trim();
    if (!hasScript && !nonce && !low.includes("'self'"))
      out.push(allow("script-src " + base, ["'self'"]));
    if (!hasConnect && !low.includes("'self'"))
      out.push(allow("connect-src " + base, ["'self'"]));
    if (
      !hasStyle &&
      (!low.includes("'self'") || !low.includes("'unsafe-inline'"))
    )
      out.push(allow("style-src " + base, ["'self'", "'unsafe-inline'"]));
  }
  return { policy: out.join("; "), nonce };
}
export function adaptCsp(header) {
  if (!header) return { header, nonce: "" };
  const policies = (Array.isArray(header) ? header : [header])
    .flatMap((h) => String(h).split(","))
    .map((p) => p.trim())
    .filter(Boolean)
    .map(adaptCspPolicy);
  return {
    header: policies
      .map((p) => p.policy)
      .filter(Boolean)
      .join(", "),
    nonce: policies.find((p) => p.nonce)?.nonce || "",
  };
}
