// Records the README demo: docs/media/demo.gif and docs/media/panel.png.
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
const [GW, GH] = [W, H]; // GIF size; lower it if the file passes 4 MB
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
  }),
);
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
fs.mkdirSync(out, { recursive: true });
const frames = [];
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
  const shot = async (delay = 120) =>
    frames.push({ png: await p.screenshot(), delay });
  let at = { x: 640, y: 400 };
  const glide = async (x, y, n = 6) => {
    for (let i = 1; i <= n; i++) {
      await p.mouse.move(
        at.x + ((x - at.x) * i) / n,
        at.y + ((y - at.y) * i) / n,
      );
      await shot(60);
    }
    at = { x, y };
  };
  const typeInto = async (field, text, every = 4) => {
    await field.click();
    for (let i = 0; i < text.length; i += every) {
      await field.pressSequentially(text.slice(i, i + every));
      await shot(70);
    }
  };
  await p.mouse.move(at.x, at.y);
  await shot(1400);
  const box = async (el) => {
    const b = await el.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const prompt = btn("prompt");
  // The agent listens between requests, as it does in real use.
  const listen = () => {
    const wait = call("wait_for_request", { seconds: 60 });
    wait.catch(() => {}); // Closing the design ends the last one.
    return wait;
  };
  let listening = listen();
  // Point, ask, and let the agent's part claim the request, edit the draft and finish.
  const request = async (at, text, progress, change, done) => {
    await glide(at.x, at.y, 8);
    await shot(500);
    await p.mouse.down();
    await p.mouse.up();
    await shot(900);
    await glide(...Object.values(await box(prompt)), 7);
    await typeInto(prompt, text);
    await shot(600);
    await glide(...Object.values(await box(btn("send"))), 4);
    await btn("send").click();
    const { id } = await listening;
    await call("send_feedback", { id, feedback: progress });
    await btn("jobs").getByText(progress).waitFor();
    await shot(1300);
    change();
    await call("finish_request", { id, feedback: done });
    await btn("jobs").getByText(done).waitFor();
    listening = listen();
  };
  const plan = p.locator(".plan").nth(1);
  const b = await plan.boundingBox();
  // Inside the padding, so the card is picked rather than its text.
  await request(
    { x: b.x + 10, y: b.y + 60 },
    "Make this the featured plan, with a Most popular badge",
    "Editing index.html and app.css",
    () => {
      edit(
        css,
        (s) =>
          s +
          ".plan.featured { color: #fff; background: #1f5a41; border-color: #1f5a41; }\n.plan.featured button { color: #22302a; background: #f2c14e; }\n.badge { position: absolute; top: -13px; right: 20px; padding: 2px 12px; font-size: 13px; font-weight: 600; color: #22302a; background: #f2c14e; border-radius: 6px; }\n",
      );
      edit(html, (s) =>
        s.replace(
          /<article class="plan">(\s*)<h2>Household/,
          '<article class="plan featured">$1<span class="badge">Most popular</span>$1<h2>Household',
        ),
      );
    },
    "Done. Household is now the featured plan.",
  );
  await p.locator(".badge").waitFor();
  await shot(2200);
  await p.screenshot({ path: resolve(out, "panel.png") });
  const title = await p.locator("h1").boundingBox();
  await request(
    { x: title.x + 200, y: title.y + 24 },
    "Shorter headline",
    "Editing index.html",
    () =>
      edit(html, (s) =>
        s.replace("Fresh coffee, roasted the day it ships", "Roasted today"),
      ),
    "Done. The headline is now two words.",
  );
  await p.getByRole("heading", { name: "Roasted today" }).waitFor();
  await shot(1500);
  // Changed my mind: one click brings the headline back and keeps the plan.
  const undo = ui.locator(".undo-job:visible");
  await glide(...Object.values(await box(undo)), 6);
  await shot(500);
  await undo.click();
  await p.getByRole("heading", { name: /^Fresh coffee/ }).waitFor();
  assert.equal(await p.locator(".badge").count(), 1);
  await btn("jobs").getByText("Undone").first().waitFor();
  await shot(3000);
  if (process.env.DEMO_FRAMES)
    frames.forEach(({ png }, i) =>
      fs.writeFileSync(resolve(process.env.DEMO_FRAMES, i + ".png"), png),
    );
} finally {
  // Leave no draft behind: restore the edited files so close_design discards it.
  for (const [path, text] of originals) fs.writeFileSync(path, text);
  await call("close_design").catch(() => {});
  await client.close();
  await browser.close();
  fs.rmSync(staticDir, { recursive: true, force: true });
}

// Decode the PNG frames with the browser, then encode one palette for all frames.
// Pixels equal to the previous frame become transparent, which keeps the GIF small.
const decoder = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
const pixels = [];
try {
  const page = await decoder.newPage();
  for (const { png } of frames) {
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
// A sample of every fourth frame is enough for the shared palette.
const picked = pixels.filter((_, i) => i % 4 === 0);
const sample = new Uint8Array(picked.length * GW * GH * 4);
picked.forEach((f, i) => sample.set(f, i * f.length));
const palette = quantize(sample, 255);
while (palette.length < 256) palette.push([255, 0, 255]);
const clear = 255;
const gif = GIFEncoder();
let previous;
frames.forEach(({ delay }, i) => {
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
fs.writeFileSync(resolve(out, "demo.gif"), gif.bytes());
const size = fs.statSync(resolve(out, "demo.gif")).size;
const seconds = frames.reduce((n, f) => n + f.delay, 0) / 1000;
console.log(
  `${frames.length} frames, ${seconds.toFixed(0)} s, demo.gif ${(size / 1e6).toFixed(2)} MB`,
);
assert(size <= 4e6, "demo.gif must stay under 4 MB");
