import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const webSrc = path.resolve(testDir, "../../empathiq/src");
const bundle = pathToFileURL(path.resolve(testDir, "../dist/serverless.mjs")).href;
const ENV_NAMES = ["NODE_ENV", "LOG_LEVEL", "EMPATHIQ_CHAT_KEY", "EMPATHIQ_CHAT_ACCOUNT_ID", "EMPATHIQ_CHAT_MODEL"];
const savedEnv = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]));
const savedStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

process.env.NODE_ENV = "production";
process.env.LOG_LEVEL = "silent";
process.env.EMPATHIQ_CHAT_KEY = "test-chat-key";
process.env.EMPATHIQ_CHAT_ACCOUNT_ID = "test-account";
delete process.env.EMPATHIQ_CHAT_MODEL;

const realFetch = globalThis.fetch;
const { default: app } = await import(bundle);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
const base = `http://127.0.0.1:${server.address().port}`;

let providerCalls = 0;
beforeEach(() => { providerCalls = 0; });
globalThis.fetch = async (input, init) => {
  if (String(input).startsWith(base)) return realFetch(input, init);
  assert.match(String(input), /^https:\/\/api\.cloudflare\.com\//);
  providerCalls += 1;
  const content = JSON.stringify({ emotions: "calm", themes: "rest", takeaway: "breathe" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
};

after(async () => {
  globalThis.fetch = realFetch;
  if (savedStorage) Object.defineProperty(globalThis, "localStorage", savedStorage);
  else delete globalThis.localStorage;
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await new Promise((resolve) => server.close(resolve));
});

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function call(method, pathname, body) {
  const res = await fetch(base + pathname, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, headers: res.headers, text, json };
}

async function newChat(text, emotion = "sad") {
  const { id } = (await call("POST", "/api/sessions")).json;
  await call("POST", `/api/sessions/${id}/messages`, { role: "user", content: text, emotion });
  await call("POST", `/api/sessions/${id}/emotions`, { emotion, confidence: 0.9 });
  return id;
}

test("test_1_the_list_of_sessions_is_gone", async () => {
  const ids = [await newChat("SECRET_ONE"), await newChat("SECRET_TWO")];
  for (const p of ["/api/sessions", "/api/sessions/", "/api/sessions?all=1", "/API/SESSIONS", "/api/sessions//"]) {
    const res = await call("GET", p);
    assert.equal(res.status, 404, p);
    for (const hidden of ["SECRET_", ...ids]) assert.equal(res.text.includes(hidden), false, p);
  }
});

test("test_2_ids_are_random_and_never_numbers", async () => {
  const a = (await call("POST", "/api/sessions")).json;
  const b = (await call("POST", "/api/sessions")).json;
  assert.match(a.id, UUID_V4);
  assert.match(b.id, UUID_V4);
  assert.notEqual(a.id, b.id);
  const msg = (await call("POST", `/api/sessions/${a.id}/messages`, { role: "user", content: "hi" })).json;
  const mood = (await call("POST", `/api/sessions/${a.id}/emotions`, { emotion: "happy", confidence: 1 })).json;
  for (const item of [msg, mood]) {
    assert.match(item.id, UUID_V4);
    assert.equal(item.sessionId, a.id);
  }
});

test("test_3_a_guessed_id_gets_nothing", async () => {
  const real = await newChat("SECRET_REAL");
  const before = (await call("GET", `/api/sessions/${real}`)).text;
  const guesses = [
    "1", "2", "0", "-1", "undefined", "null", "__proto__", "constructor", "*", "%25", "NaN",
    "00000000-0000-4000-8000-000000000000", crypto.randomUUID(), real.slice(0, 8), `${real}0`, `%20${real}`,
  ];
  for (const guess of guesses) {
    const got = await call("GET", `/api/sessions/${guess}`);
    const patched = await call("PATCH", `/api/sessions/${guess}`, { title: "changed" });
    const summary = await call("POST", `/api/sessions/${guess}/summary`);
    const voice = await call("POST", `/api/sessions/${guess}/voice-summary`, { voiceEmotionCounts: {}, faceEmotionCounts: {} });
    assert.equal(got.status, 404, guess);
    assert.equal(patched.status, 404, guess);
    assert.deepEqual(summary.json, { summary: null }, guess);
    assert.deepEqual(voice.json, { summary: null }, guess);
    for (const res of [got, patched, summary, voice]) assert.equal(res.text.includes("SECRET_REAL"), false, guess);
  }
  assert.equal(providerCalls, 0);
  assert.equal((await call("GET", `/api/sessions/${real}`)).text, before);
});

test("test_4_the_full_id_opens_only_that_chat", async () => {
  const mine = await newChat("MY_WORDS", "sad");
  const other = await newChat("OTHER_WORDS", "angry");
  const summary = await call("POST", `/api/sessions/${mine}/summary`);
  assert.equal(summary.json.summary.takeaway, "breathe");
  const res = await call("GET", `/api/sessions/${mine}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(res.json.messages.map((m) => m.content), ["MY_WORDS"]);
  assert.deepEqual(res.json.emotionTimeline.map((e) => e.emotion), ["sad"]);
  assert.equal(JSON.parse(res.json.session.summary).themes, "rest");
  assert.equal(res.text.includes("OTHER_WORDS"), false);
  assert.equal(res.text.includes(other), false);
});

test("test_5_writing_to_an_unknown_id_stores_nothing", async () => {
  const ghost = crypto.randomUUID();
  await call("POST", `/api/sessions/${ghost}/messages`, { role: "user", content: "lost" });
  await call("POST", `/api/sessions/${ghost}/emotions`, { emotion: "sad", confidence: 1 });
  assert.equal((await call("GET", `/api/sessions/${ghost}`)).status, 404);
});

test("test_6_the_log_holds_no_id_and_no_words", () => {
  const script = `
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => String(url).includes("api.cloudflare.com")
      ? new Response("nope", { status: 500 }) : realFetch(url, init);
    const { default: app } = await import(${JSON.stringify(bundle)});
    const server = app.listen(0, "127.0.0.1", async () => {
      const at = "http://127.0.0.1:" + server.address().port;
      const post = (p, b) => fetch(at + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b ?? {}) });
      const { id } = await (await post("/api/sessions")).json();
      await post("/api/sessions/" + id + "/messages", { role: "user", content: "VISITOR_WORDS" });
      await (await fetch(at + "/api/sessions/" + id)).text();
      await (await fetch(at + "/API/Sessions/" + id + "?x=1")).text();
      await (await fetch(at + "/api/sessions/short-guess")).text();
      const failed = await post("/api/sessions/" + id + "/summary");
      console.error("RESULT " + failed.status + " " + Buffer.from(id).toString("base64"));
      setTimeout(() => process.exit(0), 100);
    });`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    timeout: 15000,
    env: { PATH: process.env.PATH, NODE_ENV: "production", LOG_LEVEL: "info", EMPATHIQ_CHAT_KEY: "test-chat-key", EMPATHIQ_CHAT_ACCOUNT_ID: "test-account" },
  });
  assert.equal(run.status, 0, run.stderr);
  const [, status, encoded] = run.stderr.match(/RESULT (\d+) (\S+)/);
  const id = Buffer.from(encoded, "base64").toString();
  assert.equal(status, "502");
  assert.match(id, UUID_V4);
  assert.match(run.stdout, /Generate summary error/);
  assert.match(run.stdout, /"url":"\/api\/sessions\/:id"/);
  assert.match(run.stdout, /"url":"\/api\/sessions\/:id\/summary"/);
  for (const hidden of [id, "short-guess", "VISITOR_WORDS"]) assert.equal(run.stdout.includes(hidden), false, hidden);
});

test("test_7_the_browser_remembers_only_its_own_ids", async () => {
  const { getMySessionIds, rememberSession } = await import(pathToFileURL(path.join(webSrc, "lib/mySessions.ts")).href);
  let saved = null;
  const setStorage = (value) => Object.defineProperty(globalThis, "localStorage", { value, configurable: true, writable: true });
  setStorage({ getItem: () => saved, setItem: (_key, value) => { saved = value; } });

  assert.deepEqual(getMySessionIds(), []);
  const ids = Array.from({ length: 25 }, () => crypto.randomUUID());
  for (const id of ids) rememberSession(id);
  assert.deepEqual(getMySessionIds(), ids.slice(5).reverse());
  rememberSession(ids[10]);
  assert.equal(getMySessionIds()[0], ids[10]);
  assert.equal(new Set(getMySessionIds()).size, 20);

  saved = JSON.stringify([ids[0], 7, null, "1", "../chat", ids[0]]);
  assert.deepEqual(getMySessionIds(), [ids[0]]);
  rememberSession("not-an-id");
  assert.deepEqual(getMySessionIds(), [ids[0]]);
  for (const junk of ["{", "{}", "null", "5"]) { saved = junk; assert.deepEqual(getMySessionIds(), []); }

  const blocked = () => { throw new Error("blocked"); };
  setStorage({ getItem: blocked, setItem: blocked });
  assert.deepEqual(getMySessionIds(), []);
  rememberSession(ids[1]);
});

test("test_8_the_app_asks_for_no_list_and_shows_no_id", () => {
  const files = fs.readdirSync(webSrc, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const bare = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(webSrc, file), "utf8");
    assert.equal(text.includes("#{sessionId}"), false, file);
    for (const line of text.split("\n")) if (/["'`]\/api\/sessions\/?["'`]/.test(line)) bare.push(line.trim());
  }
  assert.deepEqual(bare, ['const res = await fetch("/api/sessions", { method: "POST" });']);
});

test("test_9_history_loads_only_this_browsers_chats", async () => {
  const { loadMySessions } = await import(pathToFileURL(path.join(webSrc, "lib/mySessions.ts")).href);
  const [older, newer, current, empty, gone, broken] = Array.from({ length: 6 }, () => crypto.randomUUID());
  const saved = JSON.stringify([older, newer, empty, gone, broken, current]);
  Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => saved }, configurable: true, writable: true });
  const moods = Array.from({ length: 50 }, (_, i) => ({ emotion: "sad", confidence: i }));
  const chat = (id, startedAt, messageCount, emotionTimeline) => ({ session: { id, startedAt, messageCount }, messages: [], emotionTimeline });
  const answers = {
    [older]: chat(older, "2026-12-01T10:00:00.000Z", 2, []),
    [newer]: chat(newer, "2026-12-02T10:00:00.000Z", 2, moods),
    [current]: chat(current, "2026-12-03T10:00:00.000Z", 0, moods.slice(0, 1)),
    [empty]: chat(empty, "2026-12-04T10:00:00.000Z", 0, []),
  };
  const asked = [];
  const testFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(url);
    const id = url.replace("/api/sessions/", "");
    if (id === broken) throw new Error("offline");
    return answers[id] ? Response.json(answers[id]) : Response.json({ error: "Session not found" }, { status: 404 });
  };
  try {
    const list = await loadMySessions(current);
    assert.deepEqual(list.map((s) => s.id), [current, newer, older]);
    assert.equal(list[1].emotionSeries.length, 20);
    assert.equal(list[1].emotionSeries[1].confidence, 2);
    assert.deepEqual(asked.sort(), [older, newer, current, empty, gone, broken].map((id) => `/api/sessions/${id}`).sort());
    assert.deepEqual((await loadMySessions(null)).map((s) => s.id), [current, newer, older]);
  } finally {
    globalThis.fetch = testFetch;
  }
});

test("test_10_the_page_and_the_notice_say_who_to_contact_and_the_age_limit", () => {
  const page = fs.readFileSync(path.join(webSrc, "../public/privacy.html"), "utf8");
  const notice = fs.readFileSync(path.join(webSrc, "App.tsx"), "utf8").match(/<p role="note"[\s\S]*?<\/p>/)[0];
  assert.match(page, /run by one person, not a company/);
  assert.match(page, /<a href="mailto:([^"]+)">\1<\/a>/);
  assert.match(page, /only for people aged 18 or over/);
  assert.match(page, /does not check your age/);
  assert.deepEqual(page.match(/TO FILL IN: [^<]+/g), ["TO FILL IN: the legal reason under UK data protection law"]);
  assert.match(notice, /over 18s only/);
  assert.match(notice, /not a therapist/);
  assert.match(notice, /href="\/privacy\.html"/);
});
