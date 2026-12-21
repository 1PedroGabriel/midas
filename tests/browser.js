import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Queue } from "../src/queue.js";
import { instrument, instrumentHtml } from "../src/vite.js";
import { createHost } from "../src/host.js";
import http from "node:http";
import os from "node:os";
import { join } from "node:path";
import { build } from "vite";
const src = instrument("function Card(){return <button/>}", "Card.tsx");
assert.match(src, /Card.tsx:1:24/);
assert.match(src, /data-od-component="Card"/);
const q = new Queue();
assert.throws(() => q.receive({ action: "exec" }));
const abort = new AbortController();
const waiting = q.wait(10000, abort.signal);
abort.abort();
await waiting;
assert.equal(q.listeners.size, 0);
import { resolve } from "node:path";
const fixture = resolve("tests/fixture");
const built = await build({
  root: fixture,
  build: { write: false },
  logLevel: "silent",
});
for (const file of built.output)
  assert.doesNotMatch(
    String(file.code || file.source),
    /data-od-source|data-od-component|__open_designer|open-designer/,
  );
console.log("PASS unit, cancellation, production");
const html = instrumentHtml(
  '<!doctype html>\n<html><body>\n  <main><!-- <p> --><script>"<b>"</script>\n<h1>Oi</h1></main></body></html>',
  "a b.html",
);
assert.match(html, /<main data-od-source="a%20b.html:3:3">/);
assert.match(html, /<h1 data-od-source="a%20b.html:4:1">/);
assert.doesNotMatch(html, /<(html|p|b) data-od-source/);
const tmp = fs.mkdtempSync(join(os.tmpdir(), "od-host-"));
fs.writeFileSync(join(tmp, "index.html"), "<body><h1>Static</h1></body>");
fs.writeFileSync(join(tmp, ".env"), "SECRET=1");
const upstreamServer = http
  .createServer((req, res) => {
    if (req.url === "/go")
      return res
        .writeHead(302, {
          location: "http://127.0.0.1:" + upstreamServer.address().port + "/",
        })
        .end();
    res.writeHead(200, {
      "content-type": req.url === "/" ? "text/html" : "text/plain",
    });
    res.end(
      req.url === "/" ? "<body><p>" + req.headers.host + "</p></body>" : "raw",
    );
  })
  .listen(0, "127.0.0.1");
await new Promise((ok) => upstreamServer.once("listening", ok));
const upstreamUrl = new URL(
  "http://127.0.0.1:" + upstreamServer.address().port,
);
for (const opts of [{ root: tmp }, { upstream: upstreamUrl }]) {
  const host = await createHost({ queue: new Queue(), token: "t", ...opts });
  const get = (p, init) =>
    fetch(new URL(p, host.url), { redirect: "manual", ...init });
  const page = await (await get("/")).text();
  assert(page.endsWith('src="/__open_designer/overlay.js"></script></body>'));
  assert.match(
    await (await get("/__open_designer/overlay.js")).text(),
    /open-designer/,
  );
  assert.equal(
    (await get("/__open_designer", { method: "POST", body: "{}" })).status,
    403,
  );
  if (opts.root) {
    assert.match(page, /<h1 data-od-source="index.html:1:7">/);
    assert.equal((await get("/.env")).status, 404);
    assert.equal((await get("/..%2f..%2fetc/hosts")).status, 404);
  } else {
    assert.match(page, new RegExp("<p>" + upstreamUrl.host));
    assert.equal(await (await get("/x")).text(), "raw");
    assert.equal((await get("/go")).headers.get("location"), "/");
  }
  await host.close();
}
upstreamServer.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log("PASS static host and dev server proxy");
const client = new Client({ name: "od-test", version: "1" });
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  assert(!r.isError, r.content[0].text);
  return JSON.parse(r.content[0].text);
};
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [process.env.OD_SERVER || "src/server.js"],
    }),
  );
  assert.equal((await client.listTools()).tools.length, 9);
  const { url } = await call("open_design", {
    browser: false,
    project: process.env.OD_PROJECT || fixture,
  });
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
  });
  p.setDefaultTimeout(5500);
  p.setDefaultNavigationTimeout(45000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  await p.goto(url, { timeout: 30000, waitUntil: "domcontentloaded" });
  const ui = p.locator("open-designer"),
    btn = (key) => ui.locator("#" + key);
  await ui.locator("#status[data-online]").waitFor({ state: "attached" });
  if (process.env.OD_PROJECT) {
    await p.locator("h1").click();
    assert.match(await btn("info").textContent(), /main.tsx/);
    console.log("PASS external Vite project");
  } else {
    const endpoint = new URL("/__open_designer", url);
    assert.equal(
      (
        await fetch(endpoint, {
          method: "POST",
          headers: {
            origin: "https://example.org",
            Authorization: "Bearer " + url.split("#od=")[1],
            "Content-Type": "application/json",
          },
          body: "{}",
        })
      ).status,
      403,
    );
    await assert.rejects(
      call("open_design", { project: "../", browser: false }),
      /Close current project/,
    );
    const bad = await fetch(endpoint, {
      method: "POST",
      headers: {
        origin: endpoint.origin,
        Authorization: "Bearer " + url.split("#od=")[1],
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "exec" }),
    });
    assert.equal(bad.status, 400);
    const panel = ui.locator("section");
    assert.equal((await panel.boundingBox()).width, 396);
    await btn("expand").click();
    assert.equal((await panel.boundingBox()).width, 468);
    await btn("expand").click();
    const grip = await btn("grip").boundingBox();
    await p.mouse.move(grip.x + 5, grip.y + 5);
    await p.mouse.down();
    await p.mouse.move(190, 165, { steps: 8 });
    await p.mouse.up();
    const moved = await panel.boundingBox();
    assert(moved.x < 190 && moved.y < 165);
    await p.reload();
    await ui.locator("#status[data-online]").waitFor({ state: "attached" });
    assert.equal((await panel.boundingBox()).x, moved.x);
    await btn("grip").dblclick();
    assert((await panel.boundingBox()).x > 900);
    await btn("fold").click();
    assert(await btn("body").isHidden());
    await btn("fold").click();
    await p.locator("#theme").click();
    const themeIcon = JSON.parse(await ui.locator("pre").textContent())
      .items[0];
    assert.equal(themeIcon.tag, "svg");
    assert.match(themeIcon.source, /^App.tsx:/);
    assert(
      !(await p.locator("body").evaluate((n) => n.classList.contains("dark"))),
    );
    await p.evaluate(() => {
      const fixture = document.createElement("div");
      fixture.id = "icon-fixture";
      fixture.style.cssText =
        "position:fixed;top:80px;left:100px;z-index:500;background:white";
      fixture.innerHTML = `<style>#icon-fixture svg,#icon-fixture i {width:28px;height:28px;display:inline-block}#icon-fixture i::before{content:'★'}</style>
        <button data-od-source="toolbar.tsx:10:4"><svg style="pointer-events:none" viewBox="0 0 20 20"><path d="M0 0H20V20H0Z" fill="currentColor"/></svg></button>
        <button><svg data-od-source="toolbar.tsx:11:4" viewBox="0 0 20 20"><path data-od-source="toolbar.tsx:12:8" d="M0 0H20V20H0Z" fill="#222222"/></svg></button>
        <button><i class="fa-star" style="pointer-events:none"></i></button>`;
      document.body.append(fixture);
    });
    const iconTarget = async (selector, alt = false) => {
      const box = await p.locator("#icon-fixture " + selector).boundingBox();
      if (alt) await p.keyboard.down("Alt");
      await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      if (alt) await p.keyboard.up("Alt");
      return JSON.parse(await ui.locator("pre").textContent()).items[0];
    };
    const icon = await iconTarget("button:first-of-type svg");
    assert.equal(icon.tag, "svg");
    assert.equal(icon.source, null);
    assert(icon.parents.includes("toolbar.tsx:10:4"));
    await btn("parent").click();
    assert.equal(
      JSON.parse(await ui.locator("pre").textContent()).items[0].tag,
      "button",
    );
    assert.equal((await iconTarget("button:nth-of-type(2) svg")).tag, "svg");
    await btn("fill").fill("#118844");
    const iconFill = () =>
      p
        .locator("#icon-fixture button:nth-of-type(2) path")
        .evaluate((n) => getComputedStyle(n).fill);
    assert.equal(await iconFill(), "rgb(17, 136, 68)");
    await btn("undo").click();
    assert.equal(await iconFill(), "rgb(34, 34, 34)");
    assert.equal(
      (await iconTarget("button:nth-of-type(2) svg", true)).tag,
      "path",
    );
    assert.equal((await iconTarget("i")).tag, "i");
    await p.locator("#icon-fixture").evaluate((n) => n.remove());
    console.log(
      "PASS SVG, nested paths, pointer-events, CSS icon, preview and undo",
    );
    const cards = p.locator("article"),
      first = cards.first(),
      second = cards.nth(1);
    assert.equal(
      await first.getAttribute("data-od-source"),
      await second.getAttribute("data-od-source"),
    );
    const click = async (el, modifiers = []) =>
      el.click({ position: { x: 10, y: 10 }, modifiers });
    await click(first);
    await btn("background-color").fill("#ff0000");
    const color = () =>
      first.evaluate((n) => getComputedStyle(n).backgroundColor);
    assert.equal(await color(), "rgb(255, 0, 0)");
    assert.equal(
      await ui.locator(".chip").textContent(),
      "background-color: #ff0000",
    );
    await btn("undo").click();
    assert.equal(await ui.locator(".chip").count(), 0);
    assert.notEqual(await color(), "rgb(255, 0, 0)");
    await btn("redo").click();
    assert.equal(await color(), "rgb(255, 0, 0)");
    await btn("compare").click();
    assert.notEqual(await color(), "rgb(255, 0, 0)");
    await btn("compare").click();
    await btn("scope").selectOption("shared");
    assert.equal(
      await second.evaluate((n) => getComputedStyle(n).backgroundColor),
      "rgb(255, 0, 0)",
    );
    await click(second, ["Shift"]);
    const data = JSON.parse(await ui.locator("pre").textContent());
    assert.equal(data.items.length, 2);
    assert.notEqual(data.items[0].path, data.items[1].path);
    await p.locator("#cards").evaluate((n) => (n.scrollLeft = 80));
    await p.waitForTimeout(120);
    const mark = ui.locator(".mark").first();
    assert(
      Math.abs(
        (await mark.boundingBox()).x -
          (await p.locator("#cards").boundingBox()).x,
      ) < 2,
    );
    await p.locator("#cards").evaluate((n) => (n.scrollLeft = 0));
    await btn("crop").click();
    const b = await first.boundingBox();
    await p.mouse.move(b.x - 2, b.y - 2);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width + 2, b.y + b.height + 2);
    await p.mouse.up();
    assert(
      JSON.parse(await ui.locator("pre").textContent()).items.some(
        (i) => i.tag === "article",
      ),
    );
    await click(first);
    const pending = call("wait_for_request", { seconds: 10 });
    await btn("prompt").fill("Aumente o contraste");
    const submittedAt = performance.now();
    await btn("send").click();
    const job = await pending;
    console.log(
      "Browser click to waiting MCP client (ms)",
      Math.round(performance.now() - submittedAt),
    );
    assert.equal((await call("get_selection")).items[0].tag, "article");
    assert.equal(job.prompt, "Aumente o contraste");
    assert.equal(job.selection.items[0].component, "Card");
    const id = job.id;
    await call("send_feedback", { id, feedback: "Recebido" });
    await btn("jobs")
      .getByText(/Recebido/)
      .waitFor();
    await call("finish_request", { id, feedback: "Terminado" });
    await btn("jobs")
      .getByText(/Terminado/)
      .waitFor();
    await btn("prompt").fill("Segundo pedido");
    await p.reload();
    await btn("jobs")
      .getByText(/Terminado/)
      .waitFor();
    assert.equal(await btn("prompt").inputValue(), "Segundo pedido");
    await btn("edit").waitFor();
    assert.equal(await btn("send").isEnabled(), true);
    await btn("send").click();
    const secondJob = await call("wait_for_request", { seconds: 3 });
    assert.equal(secondJob.prompt, "Segundo pedido");
    assert.equal(
      secondJob.selection.items[0].path,
      job.selection.items[0].path,
    );
    await call("finish_request", {
      id: secondJob.id,
      feedback: "Segundo concluído",
    });
    await btn("jobs")
      .getByText(/Segundo concluído/)
      .waitFor();
    await btn("prompt").fill("Cancelar teste");
    await btn("send").click();
    await btn("jobs").getByRole("button", { name: "Cancel" }).click();
    assert.equal(
      (await call("get_pending_requests")).at(-1).status,
      "cancelled",
    );
    await p.locator("#table").scrollIntoViewIfNeeded();
    const cell = p.locator("tbody tr").nth(3).locator("td").first();
    await click(cell);
    await p.locator("#table").evaluate((n) => (n.scrollTop = 60));
    await p.waitForTimeout(150);
    assert(
      Math.abs((await mark.boundingBox()).y - (await cell.boundingBox()).y) < 2,
    );
    await p.evaluate(() => {
      const clip = document.createElement("div");
      clip.id = "clip";
      clip.style.cssText =
        "position:fixed;left:30px;top:125px;width:100px;height:70px;overflow:hidden;z-index:123";
      const box = document.createElement("div");
      box.id = "probe";
      box.style.cssText =
        "position:absolute;width:160px;height:45px;transform:translate(20px,10px);background:blue";
      clip.append(box);
      document.body.append(clip);
    });
    await p.mouse.click(70, 145);
    await p.waitForTimeout(100);
    const clipped = await mark.boundingBox();
    assert.equal(clipped.x, 50);
    assert.equal(clipped.width, 80);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(100);
    assert.deepEqual(await mark.boundingBox(), clipped);
    await btn("parent").click();
    await p.waitForTimeout(100);
    assert.equal((await mark.boundingBox()).width, 100);
    await p.locator("#clip").evaluate((n) => n.remove());
    await click(p.locator("main > header"));
    assert(
      await ui
        .locator("#background-color-swatch")
        .evaluate((n) => n.hasAttribute("data-transparent")),
    );
    await p.evaluate(() => window.scrollTo(0, 450));
    await p.waitForTimeout(120);
    assert.equal((await mark.boundingBox()).y, 0);
    await btn("browse").click();
    await p.locator("#new").click();
    await p.waitForTimeout(100);
    await btn("pick").click();
    await p.locator("dialog h2").click();
    assert.match(await btn("info").textContent(), /App.tsx/);
    await p.setViewportSize({ width: 390, height: 780 });
    await p.waitForTimeout(120);
    assert((await ui.locator("section").boundingBox()).x >= 0);
    console.log(
      "PASS browser, crop, multi, overflow, modal, feedback, reconnect, cancel",
    );
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.reload();
    await ui.locator("#status[data-online]").waitFor({ state: "attached" });
    const project = p.locator('[data-record-id="item-420"]');
    await project.locator("h3").click();
    const selection = async () =>
      JSON.parse(await ui.locator("pre").textContent()).items[0];
    const initial = await selection();
    assert.equal(initial.component, "ItemCard");
    assert.match(initial.source, /^App.tsx:/);
    assert.equal(initial.record, "item-420");
    await btn("browse").click();
    await p.getByLabel("Sort", { exact: true }).selectOption("reverse");
    await btn("pick").click();
    const reordered = await selection();
    assert.notEqual(reordered.path, initial.path);
    assert.equal(reordered.record, initial.record);
    await btn("prompt").fill("Reorder test");
    await btn("send").click();
    const received = await call("wait_for_request", { seconds: 3 });
    assert.equal(received.selection.items[0].record, "item-420");
    await call("finish_request", {
      id: received.id,
      feedback: "Identity confirmed",
    });
    await btn("browse").click();
    const search = p.getByPlaceholder("Search project");
    await search.fill("Project 421");
    await btn("pick").click();
    assert.match(await btn("info").textContent(), /list changed/);
    await btn("browse").click();
    await search.fill("Project 420");
    await btn("pick").click();
    await project.locator("h3").click();
    await btn("browse").click();
    await project.getByLabel("Stage 420").selectOption("1");
    await p
      .locator('[data-record-id="stage-1"]')
      .getByText("Project 420")
      .waitFor();
    await btn("pick").click();
    assert.equal((await selection()).record, "item-420");
    assert.equal(
      (await selection()).path,
      await project.locator("h3").evaluate((n) => {
        const parts = [];
        for (; n !== document.body; n = n.parentElement)
          parts.unshift(
            n.localName +
              ":nth-child(" +
              (Array.from(n.parentElement.children).indexOf(n) + 1) +
              ")",
          );
        return "body > " + parts.join(" > ");
      }),
    );
    console.log(
      "PASS React records: TSX source, component, sort, filter, move",
    );
  }
  assert.deepEqual(errors, []);
  await call("close_design");
  if (!process.env.OD_PROJECT) {
    const project = fs.mkdtempSync(resolve("tests/fixture/.batch-test-"));
    try {
      const html = resolve(project, "index.html"),
        css = resolve(project, "app.css");
      fs.writeFileSync(
        html,
        "<head><meta charset=utf-8></head><h1>Original</h1>",
      );
      fs.writeFileSync(css, "h1{color:red}");
      const { draft, url } = await call("open_design", {
        project,
        browser: false,
      });
      fs.writeFileSync(resolve(draft, "app.css"), "h1{color:blue}");
      const stale = await call("review_design");
      fs.writeFileSync(
        resolve(draft, "index.html"),
        "<head><meta charset=utf-8></head><h1>Preview</h1>",
      );
      await p.goto("about:blank");
      await p.goto(url);
      assert.equal(await p.locator("h1").textContent(), "Preview");
      assert.equal(
        fs.readFileSync(html, "utf8"),
        "<head><meta charset=utf-8></head><h1>Original</h1>",
      );
      await assert.rejects(
        call("apply_design", { revision: stale.revision }),
        /Draft changed/,
      );
      const { files, revision } = await call("review_design");
      assert.deepEqual(files, ["app.css", "index.html"]);
      fs.writeFileSync(html, "external edit");
      await assert.rejects(
        call("apply_design", { revision }),
        /Project conflict/,
      );
      assert.equal(fs.readFileSync(css, "utf8"), "h1{color:red}");
      fs.writeFileSync(
        html,
        "<head><meta charset=utf-8></head><h1>Original</h1>",
      );
      assert.deepEqual(
        (await call("apply_design", { revision })).applied,
        files,
      );
      assert.equal(
        fs.readFileSync(html, "utf8"),
        "<head><meta charset=utf-8></head><h1>Preview</h1>",
      );
      assert.equal(fs.readFileSync(css, "utf8"), "h1{color:blue}");
      assert.deepEqual((await call("review_design")).files, []);
      await call("close_design");
      assert(!fs.existsSync(draft));
      assert.deepEqual(errors, []);
      console.log(
        "PASS isolated preview, stale review, conflict and batch apply",
      );
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  }
} finally {
  await client.close();
  await browser.close();
}
