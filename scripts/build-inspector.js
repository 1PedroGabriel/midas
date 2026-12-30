import { build, transform } from "esbuild";
import fs from "node:fs";

const check = process.argv.includes("--check");
const minifyAssets = {
  name: "minify-inspector-assets",
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const raw = fs.readFileSync(path, "utf8");
      const { code } = await transform(raw, { loader: "css", minify: true });
      return { contents: code.trim(), loader: "text" };
    });
    b.onLoad({ filter: /\.html$/ }, ({ path }) => {
      const raw = fs.readFileSync(path, "utf8");
      const compact = raw
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/>\s+</g, "><")
        .replace(/\s*\/>/g, "/>")
        .replace(/\s+>/g, ">")
        .replace(/\s+/g, " ")
        .trim();
      return { contents: compact, loader: "text" };
    });
  },
};
const result = await build({
  entryPoints: ["src/inspector/main.js"],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  write: false,
  plugins: [minifyAssets],
  banner: {
    js: "// Generated from src/inspector/ with npm run inspector. Edit the source modules.",
  },
});

const code = result.outputFiles[0].text;
if (/<\/script/i.test(code))
  throw Error("Built overlay must not contain </script");

if (check) {
  const current = fs.readFileSync("src/overlay.js", "utf8");
  if (current.replace(/\r\n/g, "\n") !== code.replace(/\r\n/g, "\n")) {
    console.error("src/overlay.js is out of date. Run npm run inspector.");
    process.exit(1);
  }
} else {
  fs.writeFileSync("src/overlay.js", code, "utf8");
}
