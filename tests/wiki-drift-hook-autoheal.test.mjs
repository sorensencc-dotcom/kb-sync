import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import os from "node:os";
import { spawnSync } from "node:child_process";

const repoRoot = path.resolve(import.meta.dirname, "..");
const installerPath = path.join(repoRoot, "scripts", "install-git-hooks.mjs");
const driftHookPath = path.join(repoRoot, "scripts", "git-hooks", "drift-report.sh");
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("wiki:autoheal, the command the hook points to, refreshes staging and then the wiki", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.match(pkg.scripts["wiki:autoheal"], /ingest-obsidian\.sh --incremental/);
  assert.match(pkg.scripts["wiki:autoheal"], /ingest-wiki\.sh --provider offline-template/);
});

test("obsidian ingest accepts git worktrees (.git file, not directory)", () => {
  const ingest = fs.readFileSync(
    path.join(repoRoot, "modules/obsidian/ingest-obsidian.sh"),
    "utf8"
  );
  assert.match(ingest, /rev-parse --is-inside-work-tree/);
  assert.doesNotMatch(ingest, /! -d "\$REPO_ROOT\/\.git"/);
});

test("drift hooks never modify tracked files", (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "hook-report-only-test-"));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));

  fs.mkdirSync(path.join(scratch, "obsidian/vault/wiki"), { recursive: true });
  fs.mkdirSync(path.join(scratch, "modules/wiki"), { recursive: true });
  fs.mkdirSync(path.join(scratch, "scripts/git-hooks"), { recursive: true });
  fs.copyFileSync(driftHookPath, path.join(scratch, "scripts/git-hooks/drift-report.sh"));

  fs.writeFileSync(path.join(scratch, "obsidian/vault/wiki/Page.md"), "original\n");
  fs.writeFileSync(path.join(scratch, "TODOS.md"), "## Open\n");
  fs.writeFileSync(path.join(scratch, ".gitignore"), ".drift-report.json\n");
  fs.writeFileSync(path.join(scratch, "modules/wiki/detect-drift.ts"), "");
  fs.writeFileSync(
    path.join(scratch, ".drift-report.json"),
    JSON.stringify({ status: "DRIFT_DETECTED", summary: { stale_pages_count: 3 } })
  );
  fs.copyFileSync(installerPath, path.join(scratch, "scripts/install-git-hooks.mjs"));

  for (const [exe, args] of [
    ["git", ["init", "--quiet"]],
    ["git", ["add", "-A"]],
    ["git", ["-c", "user.name=Hook test", "-c", "user.email=hook@example.invalid", "commit", "--quiet", "-m", "fixture"]],
    [process.execPath, ["scripts/install-git-hooks.mjs"]],
  ]) {
    const result = spawnSync(exe, args, { cwd: scratch, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
  }

  for (const hookName of ["post-commit", "post-merge", "post-checkout"]) {
    const result = spawnSync(
      bash,
      [
        "--noprofile",
        "--norc",
        "-c",
        `
          npx() { return 0; }
          node() { case "$*" in *summary*) echo 3;; *) echo DRIFT_DETECTED;; esac; }
          bash() { echo healed > obsidian/vault/wiki/Page.md; echo healed >> TODOS.md; return 0; }
          source .git/hooks/${hookName}
        `,
      ],
      { cwd: scratch, encoding: "utf8", timeout: 10000 }
    );
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    assert.match(`${result.stdout}${result.stderr}`, /Found 3 stale wiki page\(s\)[\s\S]*npm run wiki:autoheal/);

    const status = spawnSync("git", ["status", "--porcelain"], { cwd: scratch, encoding: "utf8", timeout: 10000 });
    assert.equal(status.status, 0, status.stderr);
    assert.equal(status.stdout, "");
  }
});

test("installer updates effective shared hooks when invoked from linked worktree", (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "hook-worktree-test-"));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const main = path.join(scratch, "main");
  const linked = path.join(scratch, "linked");
  fs.mkdirSync(main);
  for (const args of [["init", "--quiet"], ["-c", "user.name=Hook test", "-c", "user.email=hook@example.invalid", "commit", "--allow-empty", "--quiet", "-m", "fixture"], ["worktree", "add", "--quiet", "-b", "linked", linked]]) {
    const result = spawnSync("git", args, { cwd: main, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
  }
  fs.mkdirSync(path.join(linked, "scripts"));
  fs.copyFileSync(installerPath, path.join(linked, "scripts/install-git-hooks.mjs"));
  const result = spawnSync(process.execPath, ["scripts/install-git-hooks.mjs"], { cwd: linked, encoding: "utf8", timeout: 10000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(fs.readFileSync(path.join(main, ".git/hooks/post-commit"), "utf8"), /scripts\/git-hooks\/drift-report\.sh/);
  assert.equal(fs.existsSync(path.join(main, ".git/worktrees/linked/hooks")), false);
});

test("pre-commit sibling check does not write TODOS.md", () => {
  const source = fs.readFileSync(
    path.join(repoRoot, "modules/wiki/run-sibling-check.mjs"),
    "utf8"
  );
  assert.doesNotMatch(source, /appendDriftTodo/);
  assert.doesNotMatch(source, /writeFileSync/);
});

test("a change to the tracked drift script takes effect without reinstalling hooks", (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "hook-staleness-test-"));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  fs.mkdirSync(path.join(scratch, "scripts/git-hooks"), { recursive: true });
  fs.copyFileSync(installerPath, path.join(scratch, "scripts/install-git-hooks.mjs"));
  const run = (exe, args) => {
    const result = spawnSync(exe, args, { cwd: scratch, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const tracked = path.join(scratch, "scripts/git-hooks/drift-report.sh");
  run("git", ["init", "--quiet"]);
  run(process.execPath, ["scripts/install-git-hooks.mjs"]);

  fs.writeFileSync(tracked, "echo before\n");
  assert.equal(run(bash, [".git/hooks/post-checkout"]), "before\n");
  fs.writeFileSync(tracked, "echo after\n");
  assert.equal(run(bash, [".git/hooks/post-checkout"]), "after\n");
  fs.rmSync(tracked);
  assert.equal(run(bash, [".git/hooks/post-checkout"]), "");
});
