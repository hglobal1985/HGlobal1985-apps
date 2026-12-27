import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
// @ts-expect-error 純 JS 的部署腳本，沒有型別
import { inHistory } from "../../../packages/server-shared/deploy/guard.mjs";

/**
 * 淺層複製（雲端環境只下載最近幾筆提交）時，久沒部署的線上版本不可以被誤報成「不在 main 的歷史裡」（杜杜龍 2026-12-22）。
 * 用真的 git 在暫存資料夾做一個有 6 筆提交的 main，再淺層複製 2 筆來測。
 */
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "deploy-history-"));
  // 不受使用者或 CI 的 git 設定影響
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
  const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const src = join(dir, "src");
  mkdirSync(src);
  git(src, "init", "-q", "-b", "main");
  const shas: string[] = [];
  for (let i = 1; i <= 6; i++) {
    git(src, "commit", "-q", "--allow-empty", "-m", `第 ${i} 項修改 (#${i})`);
    shas.push(git(src, "rev-parse", "HEAD"));
  }
  git(src, "checkout", "-q", "-b", "side", shas[4]!);
  git(src, "commit", "-q", "--allow-empty", "-m", "沒合併的分支");
  const side = git(src, "rev-parse", "HEAD");
  git(src, "checkout", "-q", "main");
  const clone = (name: string) => {
    const to = join(dir, name);
    git(dir, "clone", "-q", "--depth", "2", "--no-single-branch", `file://${src}`, to);
    assert.equal(git(to, "rev-parse", "--is-shallow-repository"), "true");
    return to;
  };
  return { dir, env, git, clone, old: shas[0]!, last: shas[5]!, side };
}

test("部署檢查：淺層複製查不到舊版本時先補抓完整紀錄；真的沒合併的仍然擋下；抓不到就回報無法確認", () => {
  const s = setup();
  try {
    const a = s.clone("a");
    assert.equal(inHistory(s.old, "HEAD", { cwd: a, env: s.env }), "yes", "很久以前的線上版本其實在 main 裡");
    assert.equal(s.git(a, "rev-parse", "--is-shallow-repository"), "false");
    assert.equal(inHistory(s.side, "HEAD", { cwd: a, env: s.env }), "no", "從沒合併的分支部署的要認得出來");
    assert.equal(inHistory(s.last, "HEAD", { cwd: a, env: s.env }), "yes");
    const b = s.clone("b");
    s.git(b, "remote", "set-url", "origin", `file://${s.dir}/不存在`);
    assert.equal(inHistory(s.old, "HEAD", { cwd: b, env: s.env }), "unknown", "補抓失敗不可以說成不在歷史裡");
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});

test("開工簡報：線上版本三種結果分得清楚，最近合併的工作列得到現在的合併方式", () => {
  const s = setup();
  try {
    const hook = join(import.meta.dirname, "../../../.claude/hooks/session-start.sh");
    const bin = join(s.dir, "bin");
    mkdirSync(bin);
    // 假的 curl：不連線，三個 App 都回同一個線上版本
    const run = (repo: string, sha: string) => {
      writeFileSync(join(bin, "curl"), `#!/bin/sh\necho '{"sha":"${sha}"}'\n`);
      chmodSync(join(bin, "curl"), 0o755);
      return execFileSync("bash", [hook], { cwd: repo, env: { ...s.env, CLAUDE_PROJECT_DIR: repo, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    };
    const a = s.clone("a");
    const old = run(a, s.old);
    assert.match(old, /繳作業系統 線上版本 \w{7}（main 比線上新 5 個提交，還沒部署）/);
    assert.doesNotMatch(old, /不在 main 的歷史裡/);
    assert.match(old, /最近合併的工作[^\n]*\n {2}\d{4}-\d\d-\d\d 第 6 項修改 \(#6\)\n {2}\d{4}-\d\d-\d\d 第 5 項修改/);
    assert.match(run(a, s.side), /不在 main 的歷史裡/);
    const b = s.clone("b");
    s.git(b, "remote", "set-url", "origin", `file://${s.dir}/不存在`);
    const off = run(b, s.old);
    assert.match(off, /無法確認在不在 main 裡/);
    assert.doesNotMatch(off, /不在 main 的歷史裡/);
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});
