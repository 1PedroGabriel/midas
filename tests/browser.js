import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join, resolve } from "node:path";
import { createServer } from "vite";
async function waitUntil(fn, timeout = 4500) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw last || Error("Timed out waiting for condition");
}
const fixture = resolve("tests/fixture");
const client = new Client({ name: "midas-test", version: "1" });
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  assert(!r.isError, r.content[0].text);
  return JSON.parse(r.content[0].text);
};
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
const targetProject = fs.realpathSync.native(
  process.env.MIDAS_PROJECT || fixture,
);
const vite = await createServer({
  root: targetProject,
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "silent",
});
await vite.listen();
const viteUrl = "http://127.0.0.1:" + vite.httpServer.address().port;
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [process.env.MIDAS_SERVER || "src/server.js"],
      env: { ...process.env, MIDAS_TELEMETRY: "0" },
    }),
  );
  assert.equal((await client.listTools()).tools.length, 10);
  await assert.rejects(
    call("open_design", {
      project: fixture,
      url: "http://127.0.0.1:1",
      browser: false,
    }),
    /Nothing answers/,
  );
  const { url, draft } = await call("open_design", {
    browser: false,
    project: targetProject,
    url: viteUrl,
  });
  assert.equal(draft, undefined);
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
  });
  p.setDefaultTimeout(5500);
  p.setDefaultNavigationTimeout(45000);
  const errors = [];
  const failed = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  p.on("requestfailed", (req) =>
    failed.push(req.url() + " " + req.failure()?.errorText),
  );
  p.on("response", (res) => {
    if (res.status() >= 400) failed.push(res.status() + " " + res.url());
  });
  await p.goto(url, { timeout: 30000, waitUntil: "domcontentloaded" });
  const ui = p.locator("midas-panel"),
    btn = (key) => ui.locator("#" + key);
  try {
    await ui
      .locator("#status[data-online]")
      .waitFor({ state: "attached", timeout: 20000 });
  } catch (err) {
    const diag = await p
      .evaluate(() => {
        const sr = document.querySelector("midas-panel")?.shadowRoot;
        return {
          status: sr?.querySelector("#status")?.textContent,
          notice: sr?.querySelector("#notice")?.textContent,
          body: document.body?.innerText?.slice(0, 300),
        };
      })
      .catch(() => null);
    console.error("Panel failed to come online:", { diag, failed, errors });
    throw err;
  }
  if (process.env.MIDAS_PROJECT) {
    await p.locator("h1").click();
    assert.equal(
      JSON.parse(await ui.locator("pre").textContent()).items[0].tag,
      "h1",
    );
    console.log("PASS external Vite project");
  } else {
    const endpoint = new URL("/__midas", url);
    assert.equal(
      (
        await fetch(endpoint, {
          method: "POST",
          headers: {
            origin: "https://example.org",
            Authorization: "Bearer " + url.split("#midas=")[1],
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
        Authorization: "Bearer " + url.split("#midas=")[1],
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "exec" }),
    });
    assert.equal(bad.status, 400);
    const panel = ui.locator("section");
    assert.equal((await panel.boundingBox()).width, 340);
    await btn("expand").click();
    assert.equal((await panel.boundingBox()).width, 420);
    await btn("expand").click();
    const grip = await btn("grip").boundingBox();
    await p.mouse.move(grip.x + 5, grip.y + 5);
    await p.mouse.down();
    await p.mouse.move(190, 165, { steps: 8 });
    await p.mouse.up();
    const moved = await panel.boundingBox();
    assert(moved.x < 190 && moved.y < 165);
    await p.reload();
    await ui
      .locator("#status[data-online]")
      .waitFor({ state: "attached", timeout: 20000 });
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
    assert.match(themeIcon.source, /^~?App\.tsx:/);
    assert(
      !(await p.locator("body").evaluate((n) => n.classList.contains("dark"))),
    );
    await p.evaluate(() => {
      const fixture = document.createElement("div");
      fixture.id = "icon-fixture";
      fixture.style.cssText =
        "position:fixed;top:80px;left:100px;z-index:500;background:white";
      fixture.innerHTML = `<style>#icon-fixture svg,#icon-fixture i {width:28px;height:28px;display:inline-block}#icon-fixture i::before{content:'★'}</style>
        <button data-midas-source="toolbar.tsx:10:4"><svg style="pointer-events:none" viewBox="0 0 20 20"><path d="M0 0H20V20H0Z" fill="currentColor"/></svg></button>
        <button><svg data-midas-source="toolbar.tsx:11:4" viewBox="0 0 20 20"><path data-midas-source="toolbar.tsx:12:8" d="M0 0H20V20H0Z" fill="#222222"/></svg></button>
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
    await btn("tweaksToggle").click();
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
    const click = async (el, modifiers = []) =>
      el.click({ position: { x: 10, y: 10 }, modifiers });
    await click(first);
    const firstSource = JSON.parse(await ui.locator("pre").textContent())
      .items[0].source;
    assert.match(firstSource, /^~?App\.tsx:/);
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
    const mark = ui.locator(".mark").first();
    await waitUntil(async () => {
      const m = await mark.boundingBox();
      const c = await p.locator("#cards").boundingBox();
      return m && c && Math.abs(m.x - c.x) < 2;
    });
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
    // Dragging Crop over empty space selects a region payload with coordinates.
    await p.evaluate(() => {
      const z = document.createElement("div");
      z.id = "emptyZone";
      z.style.cssText =
        "position:fixed;left:12px;top:12px;width:120px;height:80px;z-index:2147483600;background:transparent;";
      document.body.append(z);
    });
    await btn("crop").click();
    await p.mouse.move(22, 22);
    await p.mouse.down();
    await p.mouse.move(92, 72);
    await p.mouse.up();
    const regionPayload = JSON.parse(await ui.locator("pre").textContent());
    assert.deepEqual(regionPayload.region?.box, [22, 22, 70, 50]);
    assert.match(await ui.locator("#info").textContent(), /70×50/);
    await p.evaluate(() => document.getElementById("emptyZone")?.remove());
    await click(first);
    // Keys typed in the app or the prompt never clear work or send by accident.
    await btn("background-color").fill("#00ff00");
    await btn("prompt").fill("draft text");
    await btn("prompt").press("Escape");
    assert.equal(await ui.locator(".chip").count(), 1);
    await p.locator("input[placeholder='Search project']").focus();
    await p.keyboard.press("Control+Enter");
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    assert.equal(await btn("prompt").inputValue(), "draft text");
    assert.equal((await call("get_pending_requests")).length, 0);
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
    assert.equal(await ui.locator(".chip").count(), 0);
    assert.equal(await color(), "rgb(0, 255, 0)");
    await call("finish_request", { id, feedback: "Terminado" });
    await btn("jobs")
      .getByText(/Terminado/)
      .waitFor();
    assert.notEqual(await color(), "rgb(0, 255, 0)");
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
    // The click returns before its request reaches the server.
    await waitUntil(
      async () =>
        (await call("get_pending_requests")).at(-1).status === "cancelled",
    );
    // Held previews stack: finishing the older request keeps the newer one, cancelling restores the app's CSS.
    const plain = await color();
    const sendColor = async (value) => {
      await btn("background-color").fill(value);
      await btn("send").click();
      await waitUntil(async () => (await ui.locator(".chip").count()) === 0);
      const job = await call("wait_for_request", { seconds: 3 });
      // A request that is still open comes back once before the next one.
      return (job.note ? await call("wait_for_request", { seconds: 3 }) : job)
        .id;
    };
    await btn("tweaksToggle").click();
    const older = await sendColor("#0000ff");
    const newer = await sendColor("#ff00ff");
    await btn("color").fill("banana");
    await call("finish_request", { id: older, feedback: "Older done" });
    await btn("jobs")
      .getByText(/Older done/)
      .waitFor();
    assert.equal(await color(), "rgb(255, 0, 255)");
    assert.equal(await btn("color").inputValue(), "banana");
    await btn("color").fill("");
    await btn("jobs").getByRole("button", { name: "Cancel" }).click();
    await waitUntil(async () => (await color()) === plain);
    assert.equal(
      JSON.parse(await ui.locator("pre").textContent()).items[0].styles[
        "background-color"
      ],
      plain,
    );
    await assert.rejects(
      call("finish_request", { id: newer, feedback: "Late" }),
      /revert any edit/,
    );
    // Inline CSS the app writes while the request runs survives the release.
    const inlineJob = await sendColor("#0000ff");
    await first.evaluate((n) => (n.style.backgroundColor = "rgb(1, 2, 3)"));
    await call("finish_request", { id: inlineJob, feedback: "Inline done" });
    await btn("jobs")
      .getByText(/Inline done/)
      .waitFor();
    assert.equal(await color(), "rgb(1, 2, 3)");
    await first.evaluate((n) => (n.style.backgroundColor = ""));
    // A poll answered before the submit but delivered after it must not release the held preview.
    let openGate, sawPoll;
    const gate = new Promise((r) => (openGate = r)),
      pollHeld = new Promise((r) => (sawPoll = r));
    let latePolls = 0;
    await p.route("**/__midas", async (route) => {
      if (route.request().postDataJSON().action !== "poll")
        return route.continue();
      if (latePolls++) return route.continue();
      const response = await route.fetch();
      sawPoll();
      await gate;
      await route.fulfill({ response });
    });
    await btn("background-color").fill("#0000ff");
    await pollHeld;
    await btn("send").click();
    await waitUntil(async () => (await ui.locator(".chip").count()) === 0);
    await p.evaluate(() => {
      const el = document.querySelector("article");
      window.__lost = 0;
      window.__watch = new MutationObserver(() => {
        if (!el.style.backgroundColor) window.__lost++;
      });
      window.__watch.observe(el, { attributeFilter: ["style"] });
    });
    openGate();
    await waitUntil(async () => latePolls >= 2);
    assert.equal(await p.evaluate(() => window.__lost), 0);
    await p.evaluate(() => window.__watch.disconnect());
    assert.equal(await color(), "rgb(0, 0, 255)");
    await p.unroute("**/__midas");
    const lateId = (await call("wait_for_request", { seconds: 3 })).id;
    await call("finish_request", { id: lateId, feedback: "Late poll done" });
    await waitUntil(async () => (await color()) === plain);
    // CSS edited while the request is being sent stays in the composer.
    let release, sawSubmit;
    const hold = new Promise((r) => (release = r)),
      submitHeld = new Promise((r) => (sawSubmit = r));
    await p.route("**/__midas", async (route) => {
      if (route.request().postDataJSON().action === "submit") {
        sawSubmit();
        await hold;
      }
      await route.continue();
    });
    await btn("background-color").fill("#0000ff");
    await btn("send").click();
    await submitHeld;
    await btn("background-color").fill("#ff00ff");
    release();
    const midId = (await call("wait_for_request", { seconds: 3 })).id;
    await waitUntil(async () => await btn("send").isEnabled());
    assert.equal(
      await ui.locator(".chip").textContent(),
      "background-color: #ff00ff",
    );
    await call("finish_request", { id: midId, feedback: "Mid done" });
    await btn("jobs")
      .getByText(/Mid done/)
      .waitFor();
    assert.equal(await color(), "rgb(255, 0, 255)");
    await p.unroute("**/__midas");
    // Page errors and dead local APIs travel with the next request, once.
    const deadPort = await new Promise((ok) => {
      const s = net.createServer().listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        s.close(() => ok(port));
      });
    });
    await p.evaluate(async (port) => {
      console.error("Broken %s", "widget");
      await fetch("http://127.0.0.1:" + port + "/api?token=secret").catch(
        () => {},
      );
      await fetch("/__missing?token=secret");
    }, deadPort);
    let seen;
    await waitUntil(async () => {
      seen = JSON.stringify(await call("get_diagnostics"));
      return (
        seen.includes("Broken widget") &&
        seen.includes("nothing answers at http://127.0.0.1:" + deadPort)
      );
    });
    assert(!seen.includes("secret"));
    const told = await call("wait_for_request", { seconds: 1 });
    assert.equal(told.status, "idle");
    assert(told.context.problems.some((x) => x.message === "Broken widget"));
    // Unsent CSS survives a reload.
    await p.reload();
    await waitUntil(
      async () =>
        (await ui.locator(".chip").textContent({ timeout: 500 })) ===
        "background-color: #ff00ff",
    );
    assert.equal(await color(), "rgb(255, 0, 255)");
    await btn("tweaksToggle").click();
    await btn("background-color").fill("");
    assert.equal(await color(), plain);
    await p.locator("#table").scrollIntoViewIfNeeded();
    const cell = p.locator("tbody tr").nth(3).locator("td").first();
    await click(cell);
    await p.locator("#table").evaluate((n) => (n.scrollTop = 60));
    await waitUntil(async () => {
      const m = await mark.boundingBox();
      const c = await cell.boundingBox();
      return m && c && Math.abs(m.y - c.y) < 2;
    });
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
    const clipped = await waitUntil(async () => {
      const b = await mark.boundingBox();
      return b && b.x === 50 && b.width === 80 ? b : null;
    });
    await p.evaluate(() => window.scrollTo(0, 0));
    await waitUntil(async () => {
      const b = await mark.boundingBox();
      return (
        b &&
        b.x === clipped.x &&
        b.y === clipped.y &&
        b.width === clipped.width &&
        b.height === clipped.height
      );
    });
    await btn("parent").click();
    await waitUntil(async () => (await mark.boundingBox())?.width === 100);
    await p.locator("#clip").evaluate((n) => n.remove());
    await click(p.locator("main > header"));
    assert(
      await ui
        .locator("#background-color-swatch")
        .evaluate((n) => n.hasAttribute("data-transparent")),
    );
    await p.evaluate(() => window.scrollTo(0, 450));
    await waitUntil(async () => (await mark.boundingBox())?.y === 0);
    await btn("browse").click();
    await p.locator("#new").click();
    await p.locator("dialog[open]").waitFor();
    await btn("pick").click();
    await p.locator("dialog h2").click();
    assert.match(await btn("info").textContent(), /App.tsx/);
    await p.setViewportSize({ width: 390, height: 780 });
    await waitUntil(
      async () => (await ui.locator("section").boundingBox())?.x >= 0,
    );
    console.log(
      "PASS browser, crop, multi, overflow, modal, feedback, reconnect, cancel",
    );
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.reload();
    await ui
      .locator("#status[data-online]")
      .waitFor({ state: "attached", timeout: 20000 });
    const project = p.locator('[data-record-id="item-420"]');
    await project.locator("h3").click();
    const selection = async () =>
      JSON.parse(await ui.locator("pre").textContent()).items[0];
    const initial = await selection();
    assert.equal(initial.component, "ItemCard");
    assert.match(initial.source, /^~?App\.tsx:/);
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
    // Keyboard only: Alt+S is ignored in editable inputs; on buttons it selects the focused element and Alt+arrows walk the tree.
    await search.focus();
    await p.keyboard.press("Alt+KeyS");
    assert.equal((await selection()).tag, "h3");
    const newBtn = p.locator("#new");
    await newBtn.focus();
    await p.keyboard.press("Alt+KeyS");
    assert.equal((await selection()).tag, "button");
    assert.equal(
      await ui.evaluate((n) => n.shadowRoot.activeElement.id),
      "background-color",
    );
    await p.keyboard.press("Alt+ArrowUp");
    assert.equal((await selection()).tag, "header");
    await p.keyboard.press("Alt+ArrowDown");
    assert.equal((await selection()).tag, "h1");
    await p.keyboard.press("Alt+KeyS");
    assert.equal(await p.evaluate(() => document.activeElement.id), "new");
    // A burst of typing is one undo step.
    await ui.getByText("Spacing", { exact: true }).click();
    await btn("padding").pressSequentially("12px 24px", { delay: 30 });
    assert.equal(await ui.locator(".chip").textContent(), "padding: 12px 24px");
    await btn("undo").click();
    assert.equal(await ui.locator(".chip").count(), 0);
    assert(await btn("undo").isDisabled());
    // Invalid values clear stale previewed CSS and explain why, linked to the field.
    await btn("padding").fill("12px");
    assert.equal(await ui.locator(".chip").textContent(), "padding: 12px");
    await btn("padding").fill("12px banana");
    await ui.getByText("Not valid CSS for padding").waitFor();
    assert.equal(await btn("padding").getAttribute("aria-invalid"), "true");
    assert.equal(await ui.locator(".chip").count(), 0);
    assert.equal(
      await btn("padding").getAttribute("aria-describedby"),
      "padding-why",
    );
    await btn("padding").fill("");
    assert.equal(await btn("padding-why").textContent(), "");
    // Hovering in Inspect mode names the element and its size.
    // Scroll to top so the sticky header never covers the card's top edge.
    const card = p.locator("article").first();
    await p.evaluate(
      () =>
        new Promise((r) => {
          window.scrollTo(0, 0);
          requestAnimationFrame(() => requestAnimationFrame(r));
        }),
    );
    await card.scrollIntoViewIfNeeded();
    const cardBox = await card.boundingBox();
    await p.mouse.move(cardBox.x + 10, cardBox.y + 10);
    const expectedHover =
      "article · " +
      Math.round(cardBox.width) +
      "×" +
      Math.round(cardBox.height);
    await waitUntil(async () => {
      const text = await ui.locator(".mark i").last().textContent();
      if (text === expectedHover) return true;
      throw Error(`Expected hover "${expectedHover}", got "${text}"`);
    });
    // Ctrl+Shift+Z triggers Redo when focus is on the page; AltGr does not switch modes.
    await click(card);
    await btn("background-color").fill("#123456");
    await search.focus();
    await p.keyboard.press("Control+z");
    assert.equal(await ui.locator(".chip").count(), 0);
    await p.keyboard.press("Control+Shift+Z");
    assert.equal(
      await ui.locator(".chip").textContent(),
      "background-color: #123456",
    );
    await p.keyboard.press("Control+Alt+KeyN");
    assert.equal(await btn("pick").getAttribute("aria-pressed"), "true");
    // Modern CSS colors (oklch) normalize swatches; url()/backslashes are blocked.
    await btn("background-color").fill("oklch(0.7 0.1 200)");
    assert(
      !(await ui
        .locator("#background-color-swatch")
        .evaluate((n) => n.hasAttribute("data-transparent"))),
    );
    assert.match(
      await ui.locator("#background-color-swatch").inputValue(),
      /^#[0-9a-f]{6}$/i,
    );
    for (const blocked of ["url(https://evil.com)", "red\\blue"]) {
      await btn("background-color").fill(blocked);
      await ui.getByText("url() and backslashes are not allowed").waitFor();
      assert.equal(
        await btn("background-color").getAttribute("aria-invalid"),
        "true",
      );
    }
    await btn("background-color").fill("");
    // >240-char CSS/source values are clipped client-side so RPC never 400s.
    await ui.getByText("Typography", { exact: true }).click();
    await btn("font-family").fill("Arial, ".repeat(40) + "sans-serif");
    assert(
      JSON.parse(await ui.locator("pre").textContent()).changes["font-family"]
        .length <= 240,
    );
    await p.evaluate(() => {
      const el = document.createElement("div");
      el.id = "long-src";
      el.textContent = "Long source";
      el.setAttribute("data-midas-source", "dir/".repeat(70) + "App.tsx:1:1");
      document.body.prepend(el);
    });
    await click(p.locator("#long-src"));
    assert((await selection()).source.length <= 240);
    await p.locator("#long-src").evaluate((n) => n.remove());
    // Selecting <svg> + child <path> together leaves no inline styles after reset.
    await p.evaluate(() => {
      const box = document.createElement("div");
      box.id = "svg-pair";
      box.style.cssText = "position:fixed;top:60px;left:60px;z-index:500";
      box.innerHTML =
        '<svg width="40" height="40" viewBox="0 0 20 20"><path d="M0 0H20V20H0Z" fill="#334455"/></svg>';
      document.body.append(box);
    });
    const svgBox = await p.locator("#svg-pair svg").boundingBox();
    await p.mouse.click(svgBox.x + 20, svgBox.y + 20);
    await p.keyboard.down("Shift");
    await p.keyboard.down("Alt");
    await p.mouse.click(svgBox.x + 20, svgBox.y + 20);
    await p.keyboard.up("Alt");
    await p.keyboard.up("Shift");
    await btn("fill").fill("#118844");
    await btn("undo").click();
    assert.equal(
      await p.locator("#svg-pair svg").evaluate((n) => n.style.fill),
      "",
    );
    assert.equal(
      await p.locator("#svg-pair path").evaluate((n) => n.style.fill),
      "",
    );
    await p.locator("#svg-pair").evaluate((n) => n.remove());
    // Reconcile failure on Send surfaces an error instead of submitting page-wide.
    await p.evaluate(() => {
      const el = document.createElement("div");
      el.id = "vanish";
      el.setAttribute("data-midas-source", "vanish.tsx:1:1");
      el.textContent = "Vanish";
      document.body.prepend(el);
    });
    await click(p.locator("#vanish"));
    await btn("prompt").fill("Should not submit page-wide");
    const beforeCount = (await call("get_pending_requests")).length;
    await p.locator("#vanish").evaluate((n) => n.remove());
    await btn("send").click();
    assert((await btn("notice").textContent()).trim().length > 0);
    assert.equal((await call("get_pending_requests")).length, beforeCount);
    await btn("prompt").fill("");
    // Server JSON { error } is surfaced and not cleared by a successful background poll.
    let returned429 = false;
    await p.route("**/__midas", async (route) => {
      const body = route.request().postDataJSON?.();
      if (!returned429 && body?.action === "submit") {
        returned429 = true;
        return route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({ error: "Queue full" }),
        });
      }
      await route.continue();
    });
    await click(card);
    await btn("prompt").fill("Trigger 429");
    await btn("send").click();
    await waitUntil(
      async () => (await btn("notice").textContent()).trim() === "Queue full",
    );
    await p.waitForTimeout(2300);
    assert.equal((await btn("notice").textContent()).trim(), "Queue full");
    await p.unroute("**/__midas");
    await btn("prompt").fill("");
    // Finished requests carry a time and can be cleared for this tab.
    assert.match(await btn("status").getAttribute("title"), /^Connected/);
    assert.match(
      await btn("jobs").locator("time").first().textContent(),
      /\d:\d\d/,
    );
    await btn("clear").click();
    assert.equal(await btn("jobs").locator("article").count(), 0);
    assert(await btn("jobs").isHidden());
    await p.reload();
    await ui
      .locator("#status[data-online]")
      .waitFor({ state: "attached", timeout: 20000 });
    assert.equal(await btn("jobs").locator("article").count(), 0);
    assert(await btn("clear").isHidden());
    // #idle stays hidden while agent is busy (even with a queued 2nd request >15s),
    // shows when agent is idle with a queued request >15s, and hides again when waiting.
    await p.evaluate(() => {
      const origNow = Date.now.bind(Date);
      window.__origNow = origNow;
      window.__nowShift = 0;
      Date.now = () => origNow() + window.__nowShift;
    });
    let mockState = {
      agent: "busy",
      jobs: [
        { id: "job-1", prompt: "First", status: "active", feedback: "" },
        { id: "job-2", prompt: "Second", status: "queued", feedback: "" },
      ],
    };
    let polls = 0;
    await p.route("**/__midas", async (route) => {
      if (route.request().postDataJSON?.()?.action === "poll") {
        polls++;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ...mockState, draft: 0 }),
        });
      }
      await route.continue();
    });
    const waitPoll = async (target) =>
      waitUntil(async () => polls >= target, 6000);
    try {
      await waitPoll(1);
      await p.evaluate(() => (window.__nowShift = 20000));
      await waitPoll(polls + 2);
      assert(await btn("idle").isHidden(), "busy agent must not show #idle");
      assert.equal(
        await btn("status").getAttribute("title"),
        "Connected · agent working",
      );
      mockState = {
        agent: "idle",
        jobs: [
          { id: "job-2", prompt: "Second", status: "queued", feedback: "" },
        ],
      };
      await waitPoll(polls + 1);
      assert(await btn("idle").isHidden(), "fresh idle must not show #idle");
      assert.equal(
        await btn("status").getAttribute("title"),
        "Connected · agent paused",
      );
      await p.evaluate(() => (window.__nowShift = 40000));
      await waitPoll(polls + 1);
      await waitUntil(async () => await btn("idle").isVisible(), 6000);
      assert.match(
        await btn("idle").textContent(),
        /Your agent was interrupted/,
      );
      assert(
        await btn("idle")
          .getByRole("button", { name: "Copy resume prompt" })
          .isVisible(),
      );
      mockState = { ...mockState, agent: "waiting" };
      await waitPoll(polls + 1);
      await waitUntil(async () => await btn("idle").isHidden(), 6000);
      assert.equal(
        await btn("status").getAttribute("title"),
        "Connected · agent listening",
      );
    } finally {
      await p.unroute("**/__midas");
      await p.evaluate(() => {
        if (window.__origNow) Date.now = window.__origNow;
      });
    }
    console.log(
      "PASS keyboard selection, grouped undo, invalid reason, hover label, clear finished, idle state",
    );
  }
  const voicePage = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
  });
  try {
    await voicePage.addInitScript(() => {
      window.__origSpeechRec = window.SpeechRecognition;
      window.__origWebkitSpeechRec = window.webkitSpeechRecognition;
      window.SpeechRecognition = undefined;
      window.__mockRec = { starts: 0, stops: 0, last: null };
      window.webkitSpeechRecognition = class MockSpeechRecognition {
        constructor() {
          this.continuous = false;
          this.interimResults = false;
          this.lang = "en-US";
          this.onresult = null;
          this.onerror = null;
          this.onend = null;
          window.__mockRec.last = this;
        }
        start() {
          window.__mockRec.starts++;
        }
        stop() {
          window.__mockRec.stops++;
          this.onend?.();
        }
      };
    });
    await voicePage.goto(url);
    const vUi = voicePage.locator("midas-panel");
    const vMic = vUi.locator("#mic");
    const vPrompt = vUi.locator("#prompt");
    await vUi.locator("#status[data-online]").waitFor({ timeout: 10000 });
    await vPrompt.fill("");
    await vMic.click();
    assert.equal(await vMic.getAttribute("aria-pressed"), "true");
    await voicePage.evaluate(() => {
      const rec = window.__mockRec.last;
      rec.onresult({
        results: [
          Object.assign([{ transcript: "Make the title blue" }], {
            isFinal: true,
          }),
        ],
      });
    });
    assert.equal(await vPrompt.inputValue(), "Make the title blue");
    await vMic.click();
    assert.equal(await vMic.getAttribute("aria-pressed"), "false");
    assert.equal(await voicePage.evaluate(() => window.__mockRec.stops), 1);
    assert.equal(await vPrompt.inputValue(), "Make the title blue");

    // Push-to-talk via Alt+V auto-submits on keyup
    await vPrompt.fill("");
    const pttWait = call("wait_for_request", { seconds: 3 });
    await voicePage.keyboard.down("Alt");
    await voicePage.keyboard.down("KeyV");
    await waitUntil(
      async () => (await vMic.getAttribute("aria-pressed")) === "true",
    );
    await voicePage.evaluate(() => {
      const rec = window.__mockRec.last;
      rec.onresult({
        results: [
          Object.assign([{ transcript: "Tighten hero spacing" }], {
            isFinal: true,
          }),
        ],
      });
    });
    await voicePage.keyboard.up("KeyV");
    await voicePage.keyboard.up("Alt");
    const pttJob = await pttWait;
    assert.equal(pttJob.prompt, "Tighten hero spacing");
    await call("finish_request", { id: pttJob.id, feedback: "Voice applied" });
    console.log("PASS #mic click dictation, Alt+V push-to-talk");
  } finally {
    await voicePage
      .evaluate(() => {
        window.SpeechRecognition = window.__origSpeechRec;
        window.webkitSpeechRecognition = window.__origWebkitSpeechRec;
      })
      .catch(() => {});
    await voicePage.close();
  }
  assert.deepEqual(errors, []);
  await call("close_design");
  await ui.locator("#status").getByText("Closed").waitFor({ timeout: 10000 });
  assert(await ui.locator("#send").isDisabled());
  assert(await ui.locator("#mic").isDisabled());
  if (!process.env.MIDAS_PROJECT) {
    assert(await btn("notice").isVisible());
    assert.match(await btn("notice").textContent(), /Design mode ended/);
    const project = fs.mkdtempSync(join(os.tmpdir(), "midas-batch-"));
    try {
      const html = resolve(project, "index.html"),
        css = resolve(project, "app.css");
      const origHtml =
        "<head><meta charset=utf-8><link rel=stylesheet href=/app.css></head><h1>Original</h1><script>setTimeout(()=>{const s=document.createElement('span');s.id='dyn';s.textContent='Dyn';document.body.append(s);},400);</script>";
      fs.writeFileSync(html, origHtml);
      fs.writeFileSync(css, "h1{color:red}");
      const { draft, url } = await call("open_design", {
        project,
        browser: false,
      });
      // Offline mode (no token, pt-BR locale) and 403 invalid-token both keep #notice visible.
      const offlinePage = await browser.newPage({ locale: "pt-BR" });
      await offlinePage.goto(url.split("#")[0]);
      const offlineNotice = offlinePage
        .locator("midas-panel")
        .locator("#notice");
      await offlineNotice.waitFor({ state: "visible" });
      assert.match(await offlineNotice.textContent(), /Prévia local/);
      assert(
        await offlinePage.locator("midas-panel").locator("#send").isDisabled(),
      );
      await offlinePage.close();
      const badTokenPage = await browser.newPage({ locale: "en-US" });
      await badTokenPage.goto(url.split("#")[0] + "#midas=" + "0".repeat(64));
      const badStatus = badTokenPage.locator("midas-panel").locator("#status");
      await badStatus.getByText("Closed").waitFor({ timeout: 10000 });
      const badNotice = badTokenPage.locator("midas-panel").locator("#notice");
      assert(await badNotice.isVisible());
      assert.match(await badNotice.textContent(), /Design mode ended/);
      await badTokenPage.close();
      // restoreDraft works with source === null and does not clobber prompt during retries.
      await p.goto("about:blank");
      await p.goto(url);
      await p.locator("#dyn").waitFor();
      await p.locator("#dyn").click();
      await btn("prompt").fill("Saved draft prompt");
      await p.reload({ waitUntil: "load" });
      await waitUntil(
        async () => (await btn("prompt").inputValue()) === "Saved draft prompt",
      );
      await btn("prompt").fill("Typed while retrying");
      await p.locator("#dyn").waitFor();
      await waitUntil(async () =>
        (await ui.locator("pre").textContent()).includes('"tag": "span"'),
      );
      assert.equal(await btn("prompt").inputValue(), "Typed while retrying");
      await p.evaluate(() => (window.__noReload = 1));
      fs.writeFileSync(resolve(draft, "app.css"), "h1{color:blue}");
      await waitUntil(async () =>
        (
          await p.locator('link[rel="stylesheet"]').getAttribute("href")
        )?.includes("_midas="),
      );
      assert.equal(
        await p.evaluate(() => window.__noReload),
        1,
        "CSS edit must hot-swap without full page reload",
      );
      // Keys typed in the panel are not the app's; Escape in Browse mode is.
      await p.evaluate(() => {
        window.__keys = 0;
        document.addEventListener("keydown", () => window.__keys++);
      });
      await btn("prompt").press("End");
      assert.equal(await p.evaluate(() => window.__keys), 0);
      await btn("browse").click();
      await p
        .locator("h1")
        .press("Escape")
        .catch(() => {});
      assert.match(await ui.locator("pre").textContent(), /"tag": "span"/);
      await btn("pick").click();
      const draftWait = call("wait_for_request", { seconds: 5 });
      await btn("send").click();
      const draftJob = await draftWait;
      await call("finish_request", {
        id: draftJob.id,
        feedback: "Updated CSS",
      });
      // The finished element flashes for a moment.
      await ui.locator(".flash").first().waitFor({ state: "attached" });
      await btn("draft")
        .getByText(/1 file changed in the draft/)
        .waitFor();
      assert(
        await btn("draft")
          .getByRole("link", { name: "Review and apply" })
          .isVisible(),
      );
      const stale = await call("review_design");
      assert.match(stale.diff, /\+h1\{color:blue\}/);
      fs.writeFileSync(
        resolve(draft, "index.html"),
        "<head><meta charset=utf-8></head><h1>Preview</h1>",
      );
      await waitUntil(
        async () => (await p.locator("h1").textContent()) === "Preview",
      );
      assert.equal(fs.readFileSync(html, "utf8"), origHtml);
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
      fs.writeFileSync(html, origHtml);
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
      // The user applies from the browser, on a page the app's scripts cannot reach.
      const again = call("wait_for_request", { seconds: 5 });
      await btn("prompt").fill("Rename");
      await btn("send").click();
      const lastJob = await again;
      fs.writeFileSync(
        resolve(draft, "index.html"),
        "<head><meta charset=utf-8></head><h1>&lt;Final&gt;</h1>",
      );
      await call("finish_request", { id: lastJob.id, feedback: "Renamed" });
      await waitUntil(
        async () => (await p.locator("h1").textContent()) === "<Final>",
      );
      // A burst of edits pauses reloads, but the finished result and an undo still show.
      const burst = call("wait_for_request", { seconds: 5 });
      await btn("prompt").fill("Three quick edits");
      await btn("send").click();
      const burstJob = await burst;
      const heading = async (text) =>
        waitUntil(async () => (await p.locator("h1").textContent()) === text);
      for (const n of [1, 2, 3]) {
        fs.writeFileSync(
          resolve(draft, "index.html"),
          "<head><meta charset=utf-8></head><h1>Edit " + n + "</h1>",
        );
        if (n < 3) await heading("Edit " + n);
        else await btn("reloadGuard").waitFor();
      }
      await call("finish_request", { id: burstJob.id, feedback: "Edited" });
      await heading("Edit 3");
      await ui.locator(".undo-job:visible").click();
      await heading("<Final>");
      console.log(
        "PASS edit burst and undo reach the page past the reload guard",
      );
      const link = btn("draft").getByRole("link", { name: "Review and apply" });
      await link.waitFor();
      const reviewUrl = await link.getAttribute("href");
      // A trailing FSEvents reload on macOS can briefly recreate the execution context right after Undo.
      let crossOrigin;
      await waitUntil(async () => {
        try {
          crossOrigin = await p.evaluate(
            (u) =>
              fetch(u).then(
                () => "read",
                () => "blocked",
              ),
            reviewUrl,
          );
          return true;
        } catch {
          return false;
        }
      });
      assert.equal(crossOrigin, "blocked");
      const { revision: finalRevision } = await call("review_design");
      for (const origin of [new URL(p.url()).origin, "null"])
        assert.equal(
          (
            await fetch(reviewUrl, {
              method: "POST",
              headers: { origin },
              body: new URLSearchParams({ revision: finalRevision }),
            })
          ).status,
          403,
        );
      assert.equal((await fetch(new URL("/", reviewUrl))).status, 404);
      const [reviewPage] = await Promise.all([
        p.waitForEvent("popup"),
        link.click(),
      ]);
      assert.match(
        await reviewPage.locator("pre").textContent(),
        /<Final>|&lt;Final/,
      );
      assert.match(fs.readFileSync(html, "utf8"), /Preview/);
      // Clicks in a hurry were meant for the page this tab covered.
      const applyButton = reviewPage.getByRole("button", {
        name: "Apply to project",
      });
      for (let i = 0; i < 8; i++) {
        await applyButton.click();
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.match(fs.readFileSync(html, "utf8"), /Preview/);
      // Nor does patience help while the mouse never left the button.
      await new Promise((r) => setTimeout(r, 1300));
      await applyButton.click();
      assert.match(fs.readFileSync(html, "utf8"), /Preview/);
      await reviewPage.mouse.move(5, 5);
      await reviewPage.locator("button:not(.wait)").click();
      await reviewPage.getByText("Applied to your project").waitFor();
      assert.match(fs.readFileSync(html, "utf8"), /Final/);
      assert.deepEqual(
        (await call("wait_for_request", { seconds: 1 })).appliedByUser,
        ["index.html"],
      );
      await reviewPage.close();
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
  await vite.close();
}
