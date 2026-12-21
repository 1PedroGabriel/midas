import { relative, isAbsolute, resolve, dirname } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { instrument } from "./instrument.js";

const configs = ["js", "mjs", "ts", "cjs", "mts", "cts"].map(
  (ext) => "vite.config." + ext,
);

function viteEntry(root) {
  try {
    return createRequire(resolve(root, "package.json")).resolve(
      "vite/package.json",
    );
  } catch {}
}

// The app must declare Vite itself: a copy hoisted by a monorepo root is not enough.
export function declaresVite(root, pkg) {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  return (
    Boolean(deps.vite || configs.some((f) => existsSync(resolve(root, f)))) &&
    Boolean(viteEntry(root))
  );
}

// Public plugin: `vite --mode design` injects the overlay and tags JSX sources.
export default function designer() {
  let root;
  return {
    name: "open-designer",
    enforce: "pre",
    apply: (_, env) => env.command === "serve" && env.mode === "design",
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml() {
      return [
        {
          tag: "script",
          attrs: { type: "module" },
          children: readFileSync(
            new URL("./overlay.js", import.meta.url),
            "utf8",
          ),
          injectTo: "body",
        },
      ];
    },
    transform(code, id) {
      const file = relative(root, id).replaceAll("\\", "/");
      if (
        code.includes(' data-od-source="') ||
        !/\.[jt]sx$/.test(file) ||
        file.startsWith("..") ||
        isAbsolute(file) ||
        file.includes("node_modules") ||
        file.includes("\0")
      )
        return;
      return { code: instrument(code, file), map: null };
    },
  };
}

// Vite mode: the project's own Vite serves the draft copy with the bridge and plugin added.
export async function startVite(root, draftRoot, queue, token) {
  const { createServer } = await import(
    pathToFileURL(resolve(dirname(viteEntry(root)), "dist/node/index.js")).href
  );
  const bridge = {
    name: "designer-bridge",
    enforce: "pre",
    configureServer(s) {
      s.middlewares.use(queue.middleware(token));
    },
    configResolved(c) {
      if (
        c.server.host !== "127.0.0.1" ||
        c.server.https ||
        c.server.middlewareMode ||
        c.server.hmr?.port ||
        c.server.hmr?.host
      )
        throw Error("Requires local HTTP Vite with default HMR");
    },
  };
  const configFile = configs.map((f) => resolve(root, f)).find(existsSync);
  const vite = await createServer({
    root: draftRoot,
    configFile: configFile ?? false,
    // Each session gets a new draft; a per-project cache keeps dependency pre-bundling warm.
    cacheDir: resolve(
      homedir(),
      ".open-designer",
      "vite-cache",
      createHash("sha256").update(root).digest("hex").slice(0, 16),
    ),
    envDir: root,
    mode: "design",
    logLevel: "silent",
    plugins: [bridge, designer()],
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: false,
      cors: false,
      open: false,
    },
  });
  try {
    await vite.listen();
  } catch (e) {
    await vite.close();
    throw e;
  }
  return { url: vite.resolvedUrls.local[0], close: () => vite.close() };
}
