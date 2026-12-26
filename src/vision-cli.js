import { randomBytes } from "node:crypto";
import { Queue } from "./queue.js";
import { createHost, openBrowser } from "./host.js";
import { ensureGazeModels, gazeStatus } from "./gaze-models.js";

export async function runVisionCli() {
  const token = randomBytes(32).toString("hex");
  const queue = new Queue();
  const host = await createHost({ queue, token });
  const studioBase = new URL("/__midas/vision", host.url).href;
  const studioUrl = studioBase + "#midas=" + token;
  console.log("Midas Vision studio: " + studioBase);

  let closed = false;
  const shutdown = async () => {
    if (closed) return;
    closed = true;
    await host.close().catch(() => {});
    process.exit(0);
  };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, shutdown);

  openBrowser(studioUrl);

  const initial = gazeStatus();
  if (!initial.ready) {
    console.log("Downloading local eye-tracking models...");
    const progress = setInterval(() => {
      const s = gazeStatus();
      if (s.ready || !s.downloading) clearInterval(progress);
      else console.log(`  ${s.progress}%`);
    }, 1000);
    progress.unref?.();
    try {
      await ensureGazeModels();
      console.log("Local eye-tracking models ready.");
    } catch (err) {
      console.warn(
        "Model download failed (you can retry in the browser): " +
          (err?.message || err),
      );
    } finally {
      clearInterval(progress);
    }
  } else {
    console.log("Local eye-tracking models ready.");
  }
  console.log("Press Ctrl+C to close.");
}
