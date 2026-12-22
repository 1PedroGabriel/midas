import { build } from "esbuild";
import fs from "node:fs";

const check = process.argv.includes("--check");
const result = await build({
  entryPoints: ["src/inspector/main.js"],
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  write: false,
  loader: { ".css": "text", ".html": "text" },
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
