import { build } from "esbuild";
await build({
  entryPoints: ["src/inspector/main.js"],
  outfile: "src/overlay.js",
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  loader: { ".css": "text", ".html": "text" },
  banner: {
    js: "// Generated from src/inspector/ with npm run inspector. Edit the source modules.",
  },
});
