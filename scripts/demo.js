// Records the README visuals:
// - docs/media/demo.gif (floating panel drag + click-to-edit + class-wide edit + 1-click Undo)
// - docs/media/styles-demo.gif (live CSS Styles drawer editing: This item only -> All matching + Show before/after)
// - docs/media/crop-demo.gif (Crop mode dragging an empty area + agent creating new UI right inside it)
// Drives scripts/demo-app through the real MCP server and plays the agent's part.
// Run with `npm run demo` (Edge on Windows, Playwright Chromium elsewhere).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import gifenc from "gifenc";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
const { GIFEncoder, quantize, applyPalette } = gifenc;
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const out = resolve("docs/media");
const [W, H] = [1280, 800];
const [GW, GH] = [W, H]; // GIF size; lower if file exceeds 4 MB
const client = new Client({ name: "midas-demo", version: "1" });
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  assert(!r.isError, r.content[0].text);
  return JSON.parse(r.content[0].text);
};
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ["src/server.js"],
    env: { ...process.env, MIDAS_TELEMETRY: "0" },
  }),
);
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
fs.mkdirSync(out, { recursive: true });
const frames = [];
const styleFrames = [];
const cropFrames = [];
const staticDir = fs.mkdtempSync(join(os.tmpdir(), "midas-demo-"));
const originals = new Map();
try {
  fs.cpSync("scripts/demo-app", staticDir, { recursive: true });
  const opened = await call("open_design", {
    project: staticDir,
    browser: false,
  });
  for (const f of ["index.html", "app.css"]) {
    const path = join(opened.draft, f);
    originals.set(path, fs.readFileSync(path, "utf8"));
  }
  const [html, css] = originals.keys();
  const edit = (path, change) => {
    const before = fs.readFileSync(path, "utf8"),
      after = change(before);
    assert.notEqual(after, before);
    fs.writeFileSync(path, after);
  };
  const p = await browser.newPage({
    viewport: { width: W, height: H },
    locale: "en-US",
    colorScheme: "light",
  });
  // Screenshots have no pointer, so draw one. pointer-events: none keeps it out of hit tests.
  // An init script, because an HTML edit reloads the page.
  await p.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      const c = document.createElement("div");
      const place = (at) => (c.style.transform = `translate(${at})`);
      c.style.cssText =
        "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:22px;height:22px";
      place(sessionStorage.demoPointer ?? "640px,400px");
      c.innerHTML =
        '<svg viewBox="0 0 22 22" width="22" height="22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13.2 19.3 L10.3 13 L16.5 13 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      document.documentElement.append(c);
      addEventListener(
        "pointermove",
        (e) =>
          place(
            (sessionStorage.demoPointer = `${e.clientX - 3}px,${e.clientY - 2}px`),
          ),
        true,
      );
    }),
  );
  await p.goto(opened.url, { waitUntil: "domcontentloaded" });
  const ui = p.locator("midas-panel"),
    btn = (key) => ui.locator("#" + key);
  await ui.locator("#status[data-online]").waitFor({ state: "attached" });
  let sink = frames;
  const shot = async (delay = 120) =>
    sink.push({ png: await p.screenshot(), delay });
  let at = { x: 640, y: 380 };
  const glide = async (x, y, n = 6, record = true) => {
    for (let i = 1; i <= n; i++) {
      await p.mouse.move(
        at.x + ((x - at.x) * i) / n,
        at.y + ((y - at.y) * i) / n,
      );
      if (record) await shot(55);
      else await p.waitForTimeout(16);
    }
    at = { x, y };
  };
  const typeInto = async (field, text, every = 5) => {
    await field.click();
    for (let i = 0; i < text.length; i += every) {
      await field.pressSequentially(text.slice(i, i + every));
      await shot(65);
    }
  };
  const box = async (el) => {
    const b = await el.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  // Drag the floating Midas panel by its header across the page.
  const dragPanelTo = async (targetX, targetY, steps = 10, record = true) => {
    const hb = await ui.locator("header").boundingBox();
    const grab = { x: hb.x + 110, y: hb.y + hb.height / 2 };
    await glide(grab.x, grab.y, 6, record);
    if (record) await shot(220);
    await p.mouse.down();
    await p.waitForTimeout(30);
    await glide(targetX, targetY, steps, record);
    await p.mouse.up();
    if (record) await shot(600);
    else await p.waitForTimeout(100);
  };

  await p.mouse.move(at.x, at.y);
  await shot(1200);

  // Scene 1: Show that the chat panel floats over the entire app and can be dragged anywhere.
  await dragPanelTo(175, 290, 10, true);

  const prompt = btn("prompt");
  // The agent listens between requests, as it does in real use.
  const listen = () => {
    const wait = call("wait_for_request", { seconds: 60 });
    wait.catch(() => {}); // Closing the design ends the last one.
    return wait;
  };
  let listening = listen();
  const request = async (target, text, progress, change, done) => {
    await glide(target.x, target.y, 7);
    await shot(420);
    await p.mouse.down();
    await p.mouse.up();
    await shot(750);
    await glide(...Object.values(await box(prompt)), 6);
    await typeInto(prompt, text);
    await shot(500);
    await glide(...Object.values(await box(btn("send"))), 4);
    await btn("send").click();
    const { id } = await listening;
    await call("send_feedback", { id, feedback: progress });
    await btn("jobs").getByText(progress).waitFor();
    await shot(1100);
    change();
    await call("finish_request", { id, feedback: done });
    await btn("jobs").getByText(done).waitFor();
    listening = listen();
  };

  // Scene 2: Click a nested alert card in the complex dashboard and transform it.
  const alertEl = p.locator("#incident-alert");
  const ab = await alertEl.boundingBox();
  await request(
    { x: ab.x + 12, y: ab.y + 12 },
    "Make this a critical red banner with an Acknowledge button",
    "Editing index.html and app.css",
    () => {
      edit(
        css,
        (s) =>
          s +
          ".incident-banner.critical { background: #fef2f2; border: 1.5px solid #ef4444; box-shadow: 0 2px 10px rgba(239, 68, 68, 0.14); }\n" +
          ".incident-banner.critical strong { color: #991b1b; }\n" +
          ".incident-banner.critical p { color: #7f1d1d; }\n" +
          ".ack-btn { padding: 6px 10px; font-size: 11.5px; font-weight: 700; color: #fff; background: #dc2626; border: 0; border-radius: 6px; white-space: nowrap; }\n",
      );
      edit(html, (s) =>
        s
          .replace(
            '<div class="incident-banner" id="incident-alert">',
            '<div class="incident-banner critical" id="incident-alert">',
          )
          .replace(
            "checkout-api reported 19 timeouts in sa-east-1 · 3m ago</p>\n                </div>",
            'checkout-api reported 19 timeouts in sa-east-1 · 3m ago</p>\n                </div>\n                <button class="ack-btn" type="button">Acknowledge</button>',
          ),
      );
    },
    "Done. Upgraded to a critical banner with Acknowledge.",
  );
  await p.locator(".ack-btn").waitFor();
  await shot(1800);

  // Scene 3: Click ONE KPI card and restyle ALL cards of the same class (.kpi-card) at once, then 1-click Undo.
  const kpiCard = await p.locator("#latency-kpi").boundingBox();
  await request(
    { x: kpiCard.x + 8, y: kpiCard.y + 8 },
    "Add a gold top border to all KPI cards",
    "Editing app.css (.kpi-card)",
    () =>
      edit(
        css,
        (s) =>
          s +
          ".kpi-card { border-top: 3px solid #e5a312; background: linear-gradient(180deg, #fffdf5 0%, #ffffff 42%); }\n",
      ),
    "Done. Updated all 4 .kpi-card items.",
  );
  await shot(1500);

  const undo = ui.locator(".undo-job:visible");
  await glide(...Object.values(await box(undo)), 6);
  await shot(420);
  await undo.click();
  await btn("jobs").getByText("Undone").first().waitFor();
  assert.equal(await p.locator(".ack-btn").count(), 1);
  await shot(2400);

  // --- Second GIF: Live CSS Styles editing directly in the browser (This item only -> All matching) ---
  await btn("clear").click();
  // Double-click the header to snap the panel cleanly back to the bottom-right dock.
  const hbReset = await ui.locator("header").boundingBox();
  await p.mouse.dblclick(hbReset.x + 110, hbReset.y + hbReset.height / 2);
  await p.waitForTimeout(150);
  sink = styleFrames;
  const kpi = await p.locator("#latency-kpi").boundingBox();
  await glide(kpi.x + 8, kpi.y + 8, 5, false);
  await shot(600);
  await p.mouse.down();
  await p.mouse.up();
  await shot(600);
  await glide(...Object.values(await box(ui.locator("#tweaksToggle"))), 6);
  await ui.locator("#tweaksToggle").click();
  await shot(600);

  const setStyle = async (id, value) => {
    const input = ui.locator("#" + id);
    await glide(...Object.values(await box(input)), 5);
    await input.click();
    await input.fill("");
    for (let i = 0; i < value.length; i += 2) {
      await input.pressSequentially(value.slice(i, i + 2));
      await shot(70);
    }
    await shot(550);
  };
  await setStyle("background-color", "#0f172a");
  await setStyle("color", "#f8fafc");
  // Switch Scope from "This item only" to "All matching" so ALL 4 .kpi-card items update live at once!
  const scopeSelect = ui.locator("#scope");
  await glide(...Object.values(await box(scopeSelect)), 6);
  await shot(350);
  await scopeSelect.selectOption("shared");
  await shot(1400);
  // Toggle Show before / Show after live across all matching cards.
  const compare = ui.locator("#compare");
  await glide(...Object.values(await box(compare)), 5);
  await compare.click();
  await shot(1000);
  await compare.click();
  await shot(1800);

  // --- Third GIF: Crop mode dragging an empty area & agent creating new UI there ---
  await ui.locator("#tweaksToggle").click();
  await btn("clear")
    .click()
    .catch(() => {});
  await p.keyboard.press("Escape");
  await p.waitForTimeout(150);
  listening = listen();
  sink = cropFrames;
  await shot(600);
  await glide(...Object.values(await box(btn("crop"))), 6);
  await shot(250);
  await btn("crop").click();
  await shot(350);
  const chartBox = await p.locator(".area-chart").boundingBox();
  const rx = chartBox.x + 18;
  const ry = chartBox.y + 8;
  await glide(rx, ry, 7);
  await shot(250);
  await p.mouse.down();
  await glide(rx + 225, ry + 58, 9);
  await p.mouse.up();
  await ui
    .locator("#info")
    .getByText(/Area\s+\d+×\d+/)
    .waitFor();
  await shot(750);
  await glide(...Object.values(await box(prompt)), 6);
  await typeInto(prompt, "Add a live Peak RPS callout badge here");
  await shot(450);
  await glide(...Object.values(await box(btn("send"))), 4);
  await btn("send").click();
  const { id: cropId } = await listening;
  await call("send_feedback", {
    id: cropId,
    feedback: "Adding Peak RPS badge to chart",
  });
  await btn("jobs").getByText("Adding Peak RPS badge to chart").waitFor();
  await shot(1100);
  edit(
    css,
    (s) =>
      s +
      ".peak-badge { position: absolute; top: 8px; left: 16px; display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; background: rgba(255, 255, 255, 0.96); border: 1.5px solid #e5a312; border-radius: 9px; box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08); font-size: 12px; }\n" +
      ".peak-badge .dot { width: 8px; height: 8px; background: #e5a312; border-radius: 50%; }\n" +
      ".peak-badge strong { color: #0f172a; font-weight: 700; }\n" +
      ".peak-badge span { color: #15803d; font-weight: 700; font-size: 11px; padding: 1px 6px; background: #dcfce7; border-radius: 99px; }\n",
  );
  edit(html, (s) =>
    s.replace(
      '<div class="chart-stage">',
      '<div class="chart-stage">\n                <div class="peak-badge"><i class="dot"></i><div><small style="display:block;color:#64748b;font-size:10px;line-height:1.1">PEAK THROUGHPUT</small><strong>4,820 req/s</strong></div><span>+14%</span></div>',
    ),
  );
  await call("finish_request", {
    id: cropId,
    feedback: "Done. Added Peak RPS callout in that area.",
  });
  await p.locator(".peak-badge").waitFor();
  await btn("jobs")
    .getByText("Done. Added Peak RPS callout in that area.")
    .waitFor();
  listening = listen();
  await shot(2400);

  if (process.env.DEMO_FRAMES) {
    frames.forEach(({ png }, i) =>
      fs.writeFileSync(resolve(process.env.DEMO_FRAMES, i + ".png"), png),
    );
    styleFrames.forEach(({ png }, i) =>
      fs.writeFileSync(
        resolve(process.env.DEMO_FRAMES, "style-" + i + ".png"),
        png,
      ),
    );
    cropFrames.forEach(({ png }, i) =>
      fs.writeFileSync(
        resolve(process.env.DEMO_FRAMES, "crop-" + i + ".png"),
        png,
      ),
    );
  }
} finally {
  // Leave no draft behind: restore the edited files so close_design discards it.
  for (const [path, text] of originals) fs.writeFileSync(path, text);
  await call("close_design").catch(() => {});
  await client.close();
  await browser.close();
  fs.rmSync(staticDir, { recursive: true, force: true });
}

// Decode PNG frames with the browser, then encode one palette per GIF.
// Pixels equal to the previous frame become transparent, which keeps files small.
async function encodeGif(frameList, filename, maxBytes = 4e6) {
  const decoder = await chromium.launch(
    process.platform === "win32" ? { channel: "msedge" } : {},
  );
  const pixels = [];
  try {
    const page = await decoder.newPage();
    for (const { png } of frameList) {
      const b64 = await page.evaluate(
        async ([src, w, h]) => {
          const img = new Image();
          img.src = "data:image/png;base64," + src;
          await img.decode();
          const c = new OffscreenCanvas(w, h);
          const g = c.getContext("2d");
          g.imageSmoothingQuality = "high";
          g.drawImage(img, 0, 0, w, h);
          const data = g.getImageData(0, 0, w, h).data;
          let s = "";
          for (let i = 0; i < data.length; i += 0x8000)
            s += String.fromCharCode(...data.subarray(i, i + 0x8000));
          return btoa(s);
        },
        [png.toString("base64"), GW, GH],
      );
      pixels.push(new Uint8Array(Buffer.from(b64, "base64")));
    }
  } finally {
    await decoder.close();
  }
  const step = Math.max(1, Math.floor(pixels.length / 25));
  const picked = pixels.filter((_, i) => i % step === 0);
  const sample = new Uint8Array(picked.length * GW * GH * 4);
  picked.forEach((f, i) => sample.set(f, i * f.length));
  const palette = quantize(sample, 255);
  while (palette.length < 256) palette.push([255, 0, 255]);
  const clear = 255;
  const gif = GIFEncoder();
  let previous;
  frameList.forEach(({ delay }, i) => {
    const index = applyPalette(pixels[i], palette);
    const shown = index.slice();
    if (previous)
      for (let k = 0; k < index.length; k++)
        if (index[k] === previous[k]) index[k] = clear;
    previous = shown;
    gif.writeFrame(index, GW, GH, {
      palette,
      delay,
      transparent: i > 0,
      transparentIndex: clear,
      dispose: 1,
    });
  });
  gif.finish();
  const dest = resolve(out, filename);
  fs.writeFileSync(dest, gif.bytes());
  const size = fs.statSync(dest).size;
  const seconds = frameList.reduce((n, f) => n + f.delay, 0) / 1000;
  console.log(
    `${filename}: ${frameList.length} frames, ${seconds.toFixed(1)} s, ${(size / 1e6).toFixed(2)} MB`,
  );
  assert(size <= maxBytes, `${filename} must stay under ${maxBytes / 1e6} MB`);
}

await encodeGif(frames, "demo.gif");
await encodeGif(styleFrames, "styles-demo.gif");
await encodeGif(cropFrames, "crop-demo.gif");
