import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";

const dbModule = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/db.js")).href;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leparty-staff-test-"));

function boot(name, env = {}) {
  const file = path.join(dir, `${name}.sqlite`);
  const { ADMIN_DEFAULT_PASSWORD, HOST_DEFAULT_PASSWORD, SYNC_STAFF_PASSWORDS, ...clean } = process.env;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(dbModule)})`], {
    env: { ...clean, PARTYLIVE_DB_PATH: file, PARTYLIVE_UPLOADS_DIR: path.join(dir, "uploads"), ...env },
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  const db = new Database(file, { readonly: true });
  const hash = Object.fromEntries(db.prepare("SELECT username, password_hash FROM admin_user").all().map((x) => [x.username, x.password_hash]));
  db.close();
  return { log: r.stdout, ok: (user, pw) => bcrypt.compareSync(pw, hash[user]) };
}

test("no password configured: random passwords, printed once", () => {
  const a = boot("random");
  const pw = Object.fromEntries([...a.log.matchAll(/(admin|host) 初始密码: (\S+)/g)].map((m) => [m[1], m[2]]));
  assert.ok(pw.admin.length >= 12 && pw.host.length >= 12 && pw.admin !== pw.host);
  assert.ok(a.ok("admin", pw.admin) && a.ok("host", pw.host));
  assert.ok(!boot("random").log.includes("初始密码"));
});

test("configured passwords are used and never logged", () => {
  const a = boot("env", { ADMIN_DEFAULT_PASSWORD: "ut-admin-one", HOST_DEFAULT_PASSWORD: "ut-host-one" });
  assert.ok(a.ok("admin", "ut-admin-one") && a.ok("host", "ut-host-one"));
  assert.ok(!/ut-(admin|host)-one/.test(a.log));
});

test("existing accounts change only when SYNC_STAFF_PASSWORDS=1", () => {
  const next = { ADMIN_DEFAULT_PASSWORD: "ut-admin-two", HOST_DEFAULT_PASSWORD: "ut-host-two" };
  assert.ok(boot("env", next).ok("admin", "ut-admin-one"));
  const b = boot("env", { ...next, SYNC_STAFF_PASSWORDS: "1" });
  assert.ok(b.ok("admin", "ut-admin-two") && b.ok("host", "ut-host-two"));
});
