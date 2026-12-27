import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { createBranchDraft } from "../../src/branch.js";
import { createDraft } from "../../src/draft.js";
import { withProject } from "../helpers.js";

test("draft excludes secrets, keeps nested src/dist, locks concurrent sessions, resumes fallback and rolls back created dirs", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-sec-"));
  fs.writeFileSync(join(project, "a.css"), "a{}");
  fs.writeFileSync(join(project, ".env"), "SECRET=1");
  fs.writeFileSync(join(project, ".env.local"), "SECRET=2");
  fs.writeFileSync(join(project, ".npmrc"), "//registry/:_authToken=1");
  fs.writeFileSync(join(project, ".netrc"), "machine x");
  fs.writeFileSync(join(project, "credentials.json"), "{}");
  fs.writeFileSync(join(project, "cert.pem"), "PEM");
  fs.writeFileSync(join(project, "priv.key"), "KEY");
  fs.writeFileSync(join(project, "id_rsa"), "SSH");
  fs.mkdirSync(join(project, "dist"));
  fs.writeFileSync(join(project, "dist", "bundle.js"), "root-dist");
  fs.mkdirSync(join(project, "src", "dist"), { recursive: true });
  fs.writeFileSync(join(project, "src", "dist", "keep.js"), "nested-dist");
  fs.writeFileSync(join(project, "blocker"), "not a dir");
  try {
    const d = await createDraft(project);
    for (const secret of [
      ".env",
      ".env.local",
      ".npmrc",
      ".netrc",
      "credentials.json",
      "cert.pem",
      "priv.key",
      "id_rsa",
    ])
      assert(!fs.existsSync(join(d.root, secret)), secret);
    assert(!fs.existsSync(join(d.root, "dist", "bundle.js")));
    assert(fs.existsSync(join(d.root, "src", "dist", "keep.js")));
    // Live lock blocks concurrent session.
    await assert.rejects(createDraft(project), /locked by running process/);
    // Rollback cleans newly created directories on failure.
    fs.writeFileSync(join(d.root, "a.css"), "a{color:blue}");
    fs.mkdirSync(join(d.root, "freshdir", "sub"), { recursive: true });
    fs.writeFileSync(join(d.root, "freshdir", "sub", "f.css"), "f{}");
    fs.rmSync(join(d.root, "blocker"));
    const kept = fs.readFileSync(join(project, "blocker"), "utf8");
    // The last write fails because the project has a file where the draft has a folder.
    fs.mkdirSync(join(d.root, "zdir"));
    fs.writeFileSync(join(d.root, "zdir", "new.css"), "x{}");
    fs.writeFileSync(join(project, "zdir"), "not a dir");
    const rev = d.review().revision;
    assert.throws(() => d.apply(rev));
    assert.equal(fs.readFileSync(join(project, "a.css"), "utf8"), "a{}");
    assert(!fs.existsSync(join(project, "freshdir")));
    assert.equal(fs.readFileSync(join(project, "blocker"), "utf8"), kept);
    fs.rmSync(join(project, "zdir"));
    fs.rmSync(join(d.root, "zdir"), { recursive: true, force: true });
    fs.rmSync(join(d.root, "freshdir"), { recursive: true, force: true });
    fs.writeFileSync(join(d.root, "blocker"), kept);
    fs.rmSync(join(d.root, "a.css"));
    const delRev = d.review().revision;
    fs.writeFileSync(join(project, "a.css"), "a{margin:0}");
    assert.throws(() => d.apply(delRev), /Project conflict/);
    fs.writeFileSync(join(project, "a.css"), "a{}");
    assert.match(d.diff(), /-a\{\}/);
    assert.deepEqual(d.apply(delRev), { applied: ["a.css"] });
    assert(!fs.existsSync(join(project, "a.css")));
    assert.deepEqual(d.review().files, []);
    fs.writeFileSync(join(d.root, "a.css"), "a{}");
    const linkTarget = fs.mkdtempSync(join(os.tmpdir(), "midas-link-"));
    try {
      fs.symlinkSync(linkTarget, join(d.root, "linked"), "junction");
      assert.throws(() => d.review(), /Unsupported draft link/);
      fs.rmSync(join(d.root, "linked"), { recursive: true, force: true });
      fs.mkdirSync(join(d.root, "newdir"));
      fs.writeFileSync(join(d.root, "newdir", "x.css"), "x{}");
      fs.symlinkSync(linkTarget, join(project, "newdir"), "junction");
      const linkRev = d.review().revision;
      assert.throws(() => d.apply(linkRev), /Unsafe link/);
    } finally {
      fs.rmSync(linkTarget, { recursive: true, force: true });
    }
    d.close();
    // Stale PID lock is recovered automatically.
    const lockPath = join(project, ".midas-drafts", "session.lock");
    fs.mkdirSync(dirname(lockPath), { recursive: true });
    fs.writeFileSync(lockPath, JSON.stringify({ pid: 99999999, time: 0 }));
    const recovered = await createDraft(project);
    recovered.close();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("fallback session-* draft persists baseline and resumes", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-fb-"));
  fs.writeFileSync(join(project, "index.html"), "<h1>Orig</h1>");
  const base = join(project, ".midas-drafts");
  const fb = join(base, "session-abc123");
  fs.mkdirSync(fb, { recursive: true });
  fs.writeFileSync(join(fb, "index.html"), "<h1>Fallback</h1>");
  try {
    const first = await createDraft(project);
    assert.equal(first.resumed, false);
    first.close();
    // Simulate a fallback draft with its persisted baseline next to it.
    fs.mkdirSync(fb, { recursive: true });
    fs.writeFileSync(join(fb, "index.html"), "<h1>Fallback Edit</h1>");
    fs.writeFileSync(
      fb + ".baseline.json",
      JSON.stringify([
        [
          "index.html",
          createHash("sha256")
            .update(fs.readFileSync(join(project, "index.html")))
            .digest("hex"),
        ],
      ]),
    );
    const resumed = await createDraft(project);
    assert.equal(resumed.resumed, true);
    assert.equal(resumed.root, fb);
    assert.deepEqual(resumed.review().files, ["index.html"]);
    resumed.apply(resumed.review().revision);
    assert.equal(
      fs.readFileSync(join(project, "index.html"), "utf8"),
      "<h1>Fallback Edit</h1>",
    );
    resumed.close();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("an unapplied draft resumes and follows untouched originals", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-"));
  fs.writeFileSync(join(project, "a.css"), "a{}");
  fs.writeFileSync(join(project, "b.css"), "b{}");
  try {
    const first = await createDraft(project);
    fs.writeFileSync(join(first.root, "a.css"), "a{color:red}");
    assert(first.close().draft, "pending edits keep the draft");
    fs.writeFileSync(join(project, "b.css"), "b{margin:0}");
    const second = await createDraft(project);
    assert.equal(second.resumed, true);
    assert.deepEqual(second.review().files, ["a.css"]);
    assert.equal(
      fs.readFileSync(join(second.root, "b.css"), "utf8"),
      "b{margin:0}",
    );
    second.apply(second.review().revision);
    assert.equal(
      fs.readFileSync(join(project, "a.css"), "utf8"),
      "a{color:red}",
    );
    assert.deepEqual(second.close(), {});
    assert(!fs.existsSync(join(project, ".midas-drafts")));
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("review and close see an edit that keeps size and mtime", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-"));
  fs.writeFileSync(join(project, "a.css"), "a{color:red}");
  try {
    const d = await createDraft(project);
    const file = join(d.root, "a.css");
    const time = new Date(1700000000000);
    fs.utimesSync(file, time, time);
    assert.deepEqual(d.review(true).files, []);
    fs.writeFileSync(file, "a{color:tan}");
    fs.utimesSync(file, time, time);
    assert.deepEqual(d.review().files, ["a.css"]);
    assert(d.close().draft, "the edited draft is kept");
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("draft.diff returns unified diffs for modified/new files, truncates large diffs and ignores .astro/.angular", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-diff-"));
  fs.writeFileSync(join(project, "a.css"), "h1{color:red}\n");
  try {
    const d = await createDraft(project);
    fs.writeFileSync(join(d.root, "a.css"), "h1{color:blue}\n");
    fs.writeFileSync(join(d.root, "new.css"), "p{margin:0}\n");
    fs.mkdirSync(join(d.root, ".astro"));
    fs.writeFileSync(join(d.root, ".astro", "cache.js"), "x");
    fs.mkdirSync(join(d.root, ".angular"));
    fs.writeFileSync(join(d.root, ".angular", "cache.js"), "y");
    assert.deepEqual(d.review().files, ["a.css", "new.css"]);
    const diff = d.diff();
    assert.match(diff, /-h1\{color:red\}/);
    assert.match(diff, /\+h1\{color:blue\}/);
    assert.match(diff, /\+p\{margin:0\}/);
    fs.writeFileSync(join(d.root, "big.txt"), "line\n".repeat(400));
    const truncated = d.diff(200);
    assert.match(truncated, /diff truncated at 200 bytes/);
    d.close();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("apply deletes only what the draft deleted, and a failed apply restores everything", async () => {
  await withProject(
    { "theme.js": "old", "b/x.js": "x", "z.txt": "z", "q.sql": "-- a\n-- b\n" },
    async (dir, at) => {
      let d = await createDraft(dir);
      const inDraft = (...p) => join(d.root, ...p);
      // File to folder, folder to file, and a target that cannot be written.
      fs.rmSync(inDraft("theme.js"));
      fs.mkdirSync(inDraft("theme.js"));
      fs.writeFileSync(inDraft("theme.js", "index.js"), "new");
      fs.rmSync(inDraft("b"), { recursive: true });
      fs.writeFileSync(inDraft("b"), "now a file");
      fs.mkdirSync(inDraft("zz"));
      fs.writeFileSync(inDraft("zz", "n.js"), "n");
      fs.writeFileSync(inDraft("q.sql"), "-- a\n");
      assert.match(d.diff(), /^--- b$/m);
      fs.writeFileSync(at("zz"), "in the way");
      assert.throws(() => d.apply(d.review().revision), /Not a directory/);
      assert.equal(fs.readFileSync(at("theme.js"), "utf8"), "old");
      assert.equal(fs.readFileSync(at("b/x.js"), "utf8"), "x");
      fs.rmSync(at("zz"));
      d.apply(d.review().revision);
      assert.equal(fs.readFileSync(at("theme.js/index.js"), "utf8"), "new");
      assert.equal(fs.readFileSync(at("b"), "utf8"), "now a file");
      d.close();
      // A folder the user replaced by a file does not block the next session.
      d = await createDraft(dir);
      fs.writeFileSync(inDraft("z.txt"), "edited");
      d.close();
      fs.rmSync(at("theme.js"), { recursive: true });
      fs.writeFileSync(at("theme.js"), "file again");
      d = await createDraft(dir);
      assert.deepEqual(d.review().files, ["z.txt"]);
      assert.equal(fs.readFileSync(inDraft("theme.js"), "utf8"), "file again");
      d.close();
    },
  );
  await withProject(
    {
      "a.css": "a",
      "local.db": "data",
      "Button.js": "b",
      ".gitignore": "gen/",
    },
    async (dir, at) => {
      const git = (...args) => execFileSync("git", args, { cwd: dir });
      const sameName = fs.existsSync(at("BUTTON.js"));
      git("add", "-A");
      // The index can hold a second spelling of one file.
      if (sameName) {
        git("config", "core.ignorecase", "false");
        const sha = git("hash-object", "-w", "Button.js").toString().trim();
        git("update-index", "--add", "--cacheinfo", `100644,${sha},button.js`);
      }
      let d = await createDraft(dir);
      assert.deepEqual(d.review().files, []);
      // Generated files that git ignores neither show up nor conflict.
      for (const root of [d.root, dir]) {
        fs.mkdirSync(join(root, "gen"));
        fs.writeFileSync(join(root, "gen", "types.ts"), root);
      }
      fs.writeFileSync(join(d.root, "a.css"), "edited");
      assert.deepEqual(d.review().files, ["a.css"]);
      assert.deepEqual(d.review().ignored, [join("gen", "types.ts")]);
      // A file that git stops listing was not deleted by the agent.
      git("rm", "-q", "--cached", "local.db");
      fs.appendFileSync(at(".gitignore"), "\nlocal.db\n");
      d.close();
      d = await createDraft(dir);
      assert.deepEqual(d.review().files, ["a.css"]);
      if (sameName)
        fs.renameSync(join(d.root, "Button.js"), join(d.root, "button.js"));
      d.apply(d.review().revision);
      assert.equal(fs.readFileSync(at("local.db"), "utf8"), "data");
      assert.equal(fs.readFileSync(at("a.css"), "utf8"), "edited");
      const button = sameName ? "button.js" : "Button.js";
      assert(fs.readdirSync(dir).includes(button));
      d.close();
      // A lock from before the last boot names a pid that is someone else's now.
      fs.mkdirSync(at(".midas-drafts"), { recursive: true });
      fs.writeFileSync(
        at(".midas-drafts", "session.lock"),
        JSON.stringify({ pid: process.ppid, time: 0 }),
      );
      (await createDraft(dir)).close();
    },
    true,
  );
});

test("createDraft deduplicates case-colliding git index entries", async () => {
  await withProject(
    { "Button.js": "export const B = 1;", "a.css": "a{}" },
    async (dir, at) => {
      const git = (...args) => execFileSync("git", args, { cwd: dir });
      git("init", "-q");
      git("add", "-A");
      const sameName = fs.existsSync(at("BUTTON.js"));
      if (sameName) {
        git("config", "core.ignorecase", "false");
        const sha = git("hash-object", "-w", "Button.js").toString().trim();
        git("update-index", "--add", "--cacheinfo", `100644,${sha},button.js`);
      }
      const d = await createDraft(dir);
      try {
        assert.deepEqual(d.review().files, []);
      } finally {
        d.close();
      }
    },
  );
});

test("a temporary branch goes back to a snapshot, also for a file it had deleted", async () => {
  await withProject(
    { "a.txt": "a", "b.txt": "b" },
    async (dir, at) => {
      const git = (...args) => execFileSync("git", args, { cwd: dir });
      git("add", "-A");
      git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base");
      const d = createBranchDraft(dir);
      fs.rmSync(at("a.txt"));
      fs.writeFileSync(at("b.txt"), "edited");
      const before = d.snapshot();
      fs.writeFileSync(at("a.txt"), "a");
      fs.writeFileSync(at("b.txt"), "later");
      fs.writeFileSync(at("c.txt"), "new");
      const { restored, kept } = d.restore(before);
      assert.deepEqual(restored.sort(), ["a.txt", "b.txt", "c.txt"]);
      assert.deepEqual(kept, []);
      assert(!fs.existsSync(at("a.txt")) && !fs.existsSync(at("c.txt")));
      assert.equal(fs.readFileSync(at("b.txt"), "utf8"), "edited");
      assert.equal(
        fs.readFileSync(at(".midas-drafts", "cancelled", "b.txt"), "utf8"),
        "later",
      );
      d.close();
    },
    true,
  );
});
