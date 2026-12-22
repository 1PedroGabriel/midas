// Records the README demo: docs/media/demo.gif and docs/media/panel.png.
// Drives tests/fixture through the real MCP server and plays the agent's part.
// Run with `npm run demo` (Edge on Windows, Playwright Chromium elsewhere).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { build } from "vite";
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
let draft, cssFile, original;
try {
  await build({
    root: resolve("tests/fixture"),
    base: "./",
    build: { outDir: staticDir, emptyOutDir: true },
    logLevel: "silent",
  });
  const opened = await call("open_design", {
    project: staticDir,
    browser: false,
  });
  draft = opened.draft;
  const cssName = fs
    .readdirSync(join(draft, "assets"))
    .find((f) => f.endsWith(".css"));
  cssFile = join(draft, "assets", cssName);
  original = fs.readFileSync(cssFile, "utf8");
  const p = await browser.newPage({
    viewport: { width: W, height: H },
    locale: "en-US",
    colorScheme: "light",
  });
  await p.goto(opened.url, { waitUntil: "domcontentloaded" });
  const ui = p.locator("midas-panel"),
    btn = (key) => ui.locator("#" + key);
  await ui.locator("#status[data-online]").waitFor({ state: "attached" });
  // Screenshots have no pointer, so draw one. pointer-events: none keeps it out of hit tests.
  await p.evaluate(() => {
    const c = document.createElement("div");
    c.style.cssText =
      "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:22px;height:22px;transform:translate(640px,400px)";
    c.innerHTML =
      '<svg viewBox="0 0 22 22" width="22" height="22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13.2 19.3 L10.3 13 L16.5 13 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.documentElement.append(c);
    addEventListener(
      "pointermove",
      (e) =>
        (c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`),
      true,
    );
  });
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
  const cards = p.locator("#cards article");
  const box = async (el) => {
    const b = await el.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  // Inside the padding, so the card is picked rather than its text.
  const corner = async (el) => {
    const b = await el.boundingBox();
    return { x: b.x + 12, y: b.y + 12 };
  };
  // Hover across the cards, then pick one.
  const second = await corner(cards.nth(1));
  await glide(second.x, second.y);
  await shot(500);
  const first = await corner(cards.first());
  await glide(first.x, first.y, 5);
  await shot(500);
  await p.mouse.down();
  await p.mouse.up();
  await shot(1200);
  // Preview a color in the panel: the change appears as a chip.
  const color = btn("background-color");
  await glide(...Object.values(await box(color)), 8);
  await color.fill("");
  await typeInto(color, "#fff1cc", 2);
  await color.press("Tab");
  assert.equal(await ui.locator(".chip").count(), 1);
  await shot(1300);
  const prompt = btn("prompt");
  await glide(...Object.values(await box(prompt)), 6);
  await typeInto(
    prompt,
    "Make this card stand out: warm background and a gold border",
  );
  await shot(700);
  await glide(...Object.values(await box(btn("send"))), 5);
  // The agent: claim the request, report progress, edit the draft, finish.
  const job = call("wait_for_request", { seconds: 20 });
  await btn("send").click();
  const { id } = await job;
  await shot(900);
  await call("send_feedback", {
    id,
    feedback: "Editing app.css: warm background and gold border on this card",
  });
  await btn("jobs")
    .getByText(/Editing app.css/)
    .waitFor();
  await shot(1600);
  fs.writeFileSync(
    cssFile,
    original +
      "#cards article:first-child {\n  background: #fff1cc;\n  box-shadow: inset 0 0 0 2px #e0a800;\n}\n",
  );
  await p.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("#cards article")).boxShadow !==
      "none",
  );
  await call("finish_request", {
    id,
    feedback: "Done. The Revenue card has a warm background and a gold border.",
  });
  await btn("draft")
    .getByText(/1 file changed in the draft/)
    .waitFor();
  // Rest the pointer on the panel: over the page it would draw a hover box.
  const line = await btn("draft").boundingBox();
  await glide(line.x + 40, line.y - 16, 6);
  await shot(3500);
  await p.screenshot({ path: resolve(out, "panel.png") });
  if (process.env.DEMO_FRAMES)
    frames.forEach(({ png }, i) =>
      fs.writeFileSync(resolve(process.env.DEMO_FRAMES, i + ".png"), png),
    );
} finally {
  // Leave no draft behind: restore the edited file so close_design discards it.
  if (cssFile && original !== undefined) fs.writeFileSync(cssFile, original);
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
console.log(`${frames.length} frames, demo.gif ${(size / 1e6).toFixed(2)} MB`);
assert(size <= 4e6, "demo.gif must stay under 4 MB");
