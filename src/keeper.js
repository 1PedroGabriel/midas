// Runs the dev server for runner.js and stops it when Midas goes away, also when Midas
// is killed and cannot clean up: its end of this process's stdin closes either way.
import { spawn } from "node:child_process";

const { file, args, shell } = JSON.parse(process.argv[2]);
const child = spawn(file, args, {
  shell,
  stdio: ["ignore", "inherit", "inherit"],
  windowsHide: true,
});
child.once("error", (e) => {
  console.error(e.message);
  process.exit(1);
});
child.once("exit", (code) => process.exit(code ?? 1));
process.stdin.resume().once("close", () => {
  if (process.platform === "win32") {
    spawn("taskkill", ["/t", "/f", "/pid", String(child.pid)], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  // The runner started this process as the leader of the group that holds the dev server.
  process.on("SIGTERM", () => {});
  child.removeAllListeners("exit");
  process.kill(0, "SIGTERM");
  setTimeout(() => process.kill(0, "SIGKILL"), 1500);
});
