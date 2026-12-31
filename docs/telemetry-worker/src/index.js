const ALLOWED_EVENTS = new Set(["session_started", "request_sent"]);
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const MAX_BODY_BYTES = 256;

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const ab = enc.encode(String(a || ""));
  const bb = enc.encode(String(b || ""));
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/v1/event") {
      const len = Number(request.headers.get("content-length") || "0");
      if (len > MAX_BODY_BYTES) return new Response(null, { status: 413 });

      let raw;
      try {
        raw = await request.text();
      } catch {
        return new Response(null, { status: 400 });
      }
      if (raw.length > MAX_BODY_BYTES)
        return new Response(null, { status: 413 });

      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return new Response(null, { status: 400 });
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        return new Response(null, { status: 400 });

      const { event, version } = body;
      if (
        !ALLOWED_EVENTS.has(event) ||
        typeof version !== "string" ||
        !SEMVER_RE.test(version)
      ) {
        return new Response(null, { status: 400 });
      }

      // Only UTC day + event + version are stored. No IPs, headers, or user identifiers.
      const day = new Date().toISOString().slice(0, 10);
      await env.DB.prepare(
        `INSERT INTO events_daily (day, event, version, count)
         VALUES (?1, ?2, ?3, 1)
         ON CONFLICT(day, event, version) DO UPDATE SET count = count + 1`,
      )
        .bind(day, event, version)
        .run();

      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (request.method === "GET" && url.pathname === "/stats") {
      const expected = env.STATS_TOKEN ? "Bearer " + env.STATS_TOKEN : "";
      const got = request.headers.get("authorization") || "";
      if (!expected || !timingSafeEqual(got, expected)) {
        return new Response("Unauthorized", { status: 401 });
      }

      const totals = await env.DB.prepare(
        `SELECT event, SUM(count) AS total
         FROM events_daily
         GROUP BY event
         ORDER BY event`,
      ).all();

      const daily = await env.DB.prepare(
        `SELECT day, event, version, count
         FROM events_daily
         WHERE day >= date('now', '-30 days')
         ORDER BY day DESC, event ASC, version ASC`,
      ).all();

      return new Response(
        JSON.stringify({
          totals: totals.results || [],
          last30Days: daily.results || [],
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    return new Response("Not Found", { status: 404 });
  },
};
