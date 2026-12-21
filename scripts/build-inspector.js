import { build } from "esbuild";
await build({
  entryPoints: ["inspector/main.js"],
  outfile: "overlay.js",
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  loader: { ".css": "text", ".html": "text" },
  banner: {
    js: "// Generated from inspector/ with npm run inspector. Edit the source modules.",
  },
});
