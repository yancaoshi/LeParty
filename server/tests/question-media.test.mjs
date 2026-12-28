import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leparty-media-test-"));
process.env.PARTYLIVE_DB_PATH = path.join(dir, "t.sqlite");
process.env.PARTYLIVE_UPLOADS_DIR = path.join(dir, "uploads");
const { createApiRouter } = await import("../src/routes/api.js");
const { uploadsRouter } = await import("../src/routes/uploads.js");
const { parseQuestionBank } = await import("../src/services/questionBank.js");

let server, base, sid;
const post = async (url, body) => {
  const res = await fetch(base + url, { method: "POST", ...(body instanceof FormData ? { body } : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
  return { status: res.status, data: await res.json() };
};
const upload = (name) => { const fd = new FormData(); fd.append("file", new Blob(["x"]), name); return post("/api/uploads", fd); };
const stages = async () => (await (await fetch(`${base}/api/sessions/${sid}`)).json()).stages;

before(async () => {
  const app = express().use(express.json());
  app.use("/api/uploads", uploadsRouter);
  app.use("/api", createApiRouter({ to: () => ({ emit() {} }) }));
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  const s = await post("/api/sessions", { name: "素材测试" });
  sid = s.data.id || s.data.session?.id || s.data.sessionId;
  assert.ok(sid);
});
after(() => server.close());

const row = (...c) => c.join("\t");

test("uploads accept images and audio only", async () => {
  for (const ok of ["a.jpg", "b.PNG", "c.mp3", "d.m4a"]) assert.match((await upload(ok)).data.url, /^\/uploads\/[\w.-]+$/);
  for (const bad of ["x.html", "x.svg", "x.js", "noext"]) {
    const r = await upload(bad);
    assert.equal(r.status, 400);
    assert.match(r.data.message, /只支持图片/);
  }
});

test("parser: question types, optional header, quoted cells", () => {
  const { questions } = parseQuestionBank([
    row("题干", "选项A", "选项B"),
    row("单选", "甲", "乙", "", "", "b", "20", "15"),
    row("多数派", "甲", "乙"),
    row("填空", "", "", "", "", "老王,老李"),
    row('"两行\n题干 ""引号"""', "甲", "乙", "", "", "A"),
    row('"静夜思"的作者', "李白", "杜甫", "", "", "A"),
  ].join("\r\n"));
  assert.deepEqual(questions.map((q) => q.type), ["choice", "majority_choice", "fill_in_blank", "choice", "choice"]);
  assert.deepEqual(questions.flatMap((q) => q.errors), []);
  assert.deepEqual([questions[0].correct, questions[0].points, questions[0].seconds], ["B", 20, 15]);
  assert.equal(questions[2].correct, JSON.stringify(["老王", "老李"]));
  assert.equal(questions[3].title, '两行\n题干 "引号"');
  assert.equal(questions[4].title, '"静夜思"的作者');
});

test("parser: reports mistakes instead of guessing", () => {
  const err = (...c) => parseQuestionBank(row(...c)).questions[0].errors.join();
  assert.match(err("q", "甲", "乙", "", "", "BC"), /正确答案/);
  assert.match(err("q", "甲", "乙", "", "", "D"), /选项 D 是空的/);
  assert.match(err("q", "甲"), /至少要 2 个/);
  assert.match(err("q", "", "", "", "", ""), /没有答案/);
  assert.match(err("", "甲", "乙"), /题干/);
  assert.match(err("q", "甲", "乙", "", "", "A", "十分"), /正整数/);
});

test("parser: matches media by file name", () => {
  const files = ["天坛.JPG", "Café.mp3".normalize("NFD"), "多余.png"];
  const { questions, unusedFiles } = parseQuestionBank([
    row("1", "甲", "乙", "", "", "A", "", "", "天坛.jpg", "Café.mp3".normalize("NFC")),
    row("2", "甲", "乙", "", "", "A", "", "", "天坛"),
    row("3", "甲", "乙", "", "", "A", "", "", "没有.jpg", "天坛.jpg"),
  ].join("\n"), files);
  assert.equal(questions[0].image, files[0]);
  assert.equal(questions[0].audio, files[1]);
  assert.equal(questions[1].image, files[0]);
  assert.equal(questions[2].errors.length, 2);
  assert.deepEqual(unusedFiles, ["多余.png"]);
});

test("batch import: dry run creates nothing, errors block everything, media is linked", async () => {
  const url = `/api/sessions/${sid}/stages/batch`;
  const tsvText = [row("看图", "甲", "乙", "", "", "A", "", "", "p.jpg"), row("听歌", "甲", "乙", "", "", "B", "", "", "", "m.mp3")].join("\n");
  const dry = await post(url, { tsvText, files: ["p.jpg", "m.mp3"], dryRun: true });
  assert.equal(dry.data.questions.every((q) => !q.errors.length), true);
  assert.equal((await stages()).length, 0);

  assert.equal((await post(url, { tsvText, media: { "p.jpg": "/uploads/p.jpg" } })).status, 400);
  assert.equal((await post(url, { tsvText, media: { "p.jpg": "https://evil.example/p.jpg", "m.mp3": "/uploads/m.mp3" } })).status, 400);
  assert.equal((await stages()).length, 0);

  assert.equal((await post(url, { tsvText, media: { "p.jpg": "/uploads/1.jpg", "m.mp3": "/uploads/2.mp3" } })).data.createdCount, 2);
  const list = await stages();
  assert.deepEqual(list.map((s) => [s.photo_url, s.audio_url]), [["/uploads/1.jpg", ""], ["", "/uploads/2.mp3"]]);
});

test("single question can carry audio", async () => {
  const r = await post(`/api/sessions/${sid}/stages`, { title: "单题", options: [{ id: "A", label: "甲" }, { id: "B", label: "乙" }], correct_answer: "A", audio_url: "/uploads/3.mp3" });
  assert.equal(r.data.stage.audio_url, "/uploads/3.mp3");
});
