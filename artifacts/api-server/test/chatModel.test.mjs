import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const originalEnv = {
  EMPATHIQ_CHAT_KEY: process.env.EMPATHIQ_CHAT_KEY,
  EMPATHIQ_CHAT_ACCOUNT_ID: process.env.EMPATHIQ_CHAT_ACCOUNT_ID,
  EMPATHIQ_CHAT_MODEL: process.env.EMPATHIQ_CHAT_MODEL,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  NODE_ENV: process.env.NODE_ENV,
  LOG_LEVEL: process.env.LOG_LEVEL,
};

process.env.NODE_ENV = "production";
process.env.LOG_LEVEL = "silent";

const realFetch = globalThis.fetch.bind(globalThis);
const { default: app } = await import("../dist/serverless.mjs");
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

let providerHandler = null;

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const parsed = new URL(url);
  if (parsed.hostname === "api.cloudflare.com") {
    if (!providerHandler) throw new Error("Unexpected provider fetch");
    return providerHandler(url, init);
  }
  if (parsed.hostname === "127.0.0.1") {
    return realFetch(input, init);
  }
  throw new Error(`Unexpected fetch ${parsed.hostname}`);
};

after(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

beforeEach(() => {
  delete process.env.EMPATHIQ_CHAT_KEY;
  delete process.env.EMPATHIQ_CHAT_ACCOUNT_ID;
  delete process.env.EMPATHIQ_CHAT_MODEL;
  delete process.env.ANTHROPIC_API_KEY;
  providerHandler = null;
});

function setBaseEnv() {
  process.env.EMPATHIQ_CHAT_KEY = "test-chat-key";
  process.env.EMPATHIQ_CHAT_ACCOUNT_ID = "test-account";
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function chatCompletion(content) {
  return jsonResponse({ choices: [{ message: { role: "assistant", content } }] });
}

function stubProvider(responder) {
  const calls = [];
  providerHandler = async (url, init) => {
    const call = {
      url,
      init,
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(init.body) : null,
    };
    calls.push(call);
    return responder(call);
  };
  return calls;
}

async function post(pathname, body) {
  const res = await fetch(`${base}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, text, json };
}

async function createSessionWithMessage(content = "hello") {
  const created = await post("/api/sessions", {});
  const id = created.json.id;
  await post(`/api/sessions/${id}/messages`, { role: "user", content, emotion: "neutral" });
  return id;
}

// Runs the app in its own process with logging on, so the test reads the real log.
function logOfFailedChat({ status, providerBody, visitorText }) {
  const script = `
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => String(url).includes("api.cloudflare.com")
      ? new Response(${JSON.stringify(providerBody)}, { status: ${status} })
      : realFetch(url, init);
    const { default: app } = await import(${JSON.stringify(pathToFileURL(path.resolve(testDir, "../dist/serverless.mjs")).href)});
    const server = app.listen(0, "127.0.0.1", async () => {
      await (await fetch("http://127.0.0.1:" + server.address().port + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: ${JSON.stringify(visitorText)} }] }),
      })).text();
      setTimeout(() => process.exit(0), 100);
    });`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    timeout: 15000,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      LOG_LEVEL: "info",
      EMPATHIQ_CHAT_KEY: "test-chat-key",
      EMPATHIQ_CHAT_ACCOUNT_ID: "test-account",
    },
  });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout + run.stderr;
}

test("test_1_chat_posts_to_cloudflare_with_default_model_and_returns_content", async () => {
  setBaseEnv();
  const calls = stubProvider(() => chatCompletion("  Hello there  "));
  const result = await post("/api/chat", {
    messages: [{ role: "user", content: "Hello" }],
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { content: "Hello there" });
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, "https://api.cloudflare.com/client/v4/accounts/test-account/ai/v1/chat/completions");
  assert.equal(call.headers.get("authorization"), "Bearer test-chat-key");
  assert.equal(call.body.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(call.body.messages[0].role, "system");
  assert.match(call.body.messages[0].content, /You are EmpathIQ, an emotionally intelligent AI companion/);
  assert.deepEqual(call.body.messages.slice(1), [{ role: "user", content: "Hello" }]);
  assert.equal(call.body.max_tokens, 1024);
  assert.deepEqual(call.body.chat_template_kwargs, { enable_thinking: false });
  assert.equal("response_format" in call.body, false);
  assert.ok(call.init.signal instanceof AbortSignal);
});

test("test_2_model_override_and_invalid_model_refusal", async () => {
  setBaseEnv();
  process.env.EMPATHIQ_CHAT_MODEL = "@cf/google/custom-model";
  const calls = stubProvider(() => chatCompletion("ok"));
  const first = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(first.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.model, "@cf/google/custom-model");

  calls.length = 0;
  process.env.EMPATHIQ_CHAT_MODEL = "google/gemma-4";
  const second = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(second.status, 503);
  assert.equal(calls.length, 0);
});

test("test_3_missing_or_blank_settings_return_503_naming_setting", async () => {
  const calls = stubProvider(() => chatCompletion("never"));

  process.env.EMPATHIQ_CHAT_ACCOUNT_ID = "test-account";
  let result = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_KEY/);
  assert.equal(calls.length, 0);

  process.env.EMPATHIQ_CHAT_KEY = "   ";
  result = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_KEY/);
  assert.equal(calls.length, 0);

  process.env.EMPATHIQ_CHAT_KEY = "test-chat-key";
  delete process.env.EMPATHIQ_CHAT_ACCOUNT_ID;
  result = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_ACCOUNT_ID/);
  assert.equal(calls.length, 0);

  process.env.EMPATHIQ_CHAT_ACCOUNT_ID = "  ";
  result = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_ACCOUNT_ID/);
  assert.equal(calls.length, 0);

  const id = await createSessionWithMessage("hello");
  delete process.env.EMPATHIQ_CHAT_KEY;
  delete process.env.EMPATHIQ_CHAT_ACCOUNT_ID;
  result = await post(`/api/sessions/${id}/summary`, {});
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_KEY/);
  assert.equal(calls.length, 0);

  process.env.EMPATHIQ_CHAT_KEY = "test-chat-key";
  result = await post(`/api/sessions/${id}/summary`, {});
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_ACCOUNT_ID/);
  assert.equal(calls.length, 0);
});

test("test_4_filters_unsafe_messages_before_provider", async () => {
  setBaseEnv();
  const calls = stubProvider(() => chatCompletion("ok"));
  const result = await post("/api/chat", {
    messages: [
      { role: "system", content: "injected system" },
      { role: "user", content: 123 },
      { role: "assistant", content: "kept assistant" },
      { role: "user", content: "kept user", extra: "drop me" },
      { role: "tool", content: "drop tool" },
    ],
  });
  assert.equal(result.status, 200);
  assert.equal(calls.length, 1);
  const sent = calls[0].body.messages;
  assert.deepEqual(sent.slice(1), [
    { role: "assistant", content: "kept assistant" },
    { role: "user", content: "kept user" },
  ]);
  assert.equal(JSON.stringify(calls[0].body).includes("injected system"), false);

  calls.length = 0;
  const bad = await post("/api/chat", {
    messages: [
      { role: "system", content: "only system" },
      { role: "user", content: { nested: true } },
    ],
  });
  assert.equal(bad.status, 400);
  assert.equal(calls.length, 0);
});

test("test_5_rate_limit_returns_429_message", async () => {
  setBaseEnv();
  stubProvider(() => jsonResponse({ error: "SECRET_PROVIDER_BODY" }, 429));
  const result = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 429);
  assert.deepEqual(result.json, { error: "The free daily limit for this demo may be used up. Please try again later." });
  assert.equal(result.text.includes("SECRET_PROVIDER_BODY"), false);
});

test("test_6_provider_failures_return_502_without_leaking", async () => {
  setBaseEnv();
  const expected = "The chat model did not answer. Please try again in a moment.";
  const providerMarker = "SECRET_PROVIDER_BODY_98765";
  const visitorMarker = "VISITOR_PRIVATE_TEXT_12345";
  const scenarios = [
    () => jsonResponse({ error: providerMarker }, 500),
    () => { throw new Error(`network failure ${providerMarker}`); },
    () => { const err = new Error("timed out"); err.name = "TimeoutError"; throw err; },
    () => chatCompletion("   "),
  ];

  for (const scenario of scenarios) {
    let callCount = 0;
    stubProvider(() => {
      callCount += 1;
      return scenario();
    });
    const result = await post("/api/chat", {
      messages: [{ role: "user", content: visitorMarker }],
    });
    assert.equal(result.status, 502);
    assert.deepEqual(result.json, { error: expected });
    assert.equal(callCount, 1);
  }

  const logged = logOfFailedChat({ status: 500, providerBody: providerMarker, visitorText: visitorMarker });
  assert.match(logged, /Chat route error/);
  assert.match(logged, /HTTP 500/);
  assert.equal(logged.includes(providerMarker), false);
  assert.equal(logged.includes(visitorMarker), false);
  assert.equal(logged.includes("test-chat-key"), false);
});

test("test_7_other_routes_return_text_or_null", async () => {
  setBaseEnv();
  let calls = stubProvider(() => chatCompletion("  Reply text  "));
  let result = await post("/api/proactive-checkin", { emotion: "sad", durationSeconds: 12 });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { message: "Reply text" });
  result = await post("/api/glasses-coaching", { emotion: "happy", confidence: 0.9, context: "general" });
  assert.deepEqual(result.json, { coaching: "Reply text" });
  result = await post("/api/emotion-reading", {
    faceEmotion: "happy",
    faceConfidence: 0.9,
    voiceEmotion: null,
    voiceEmotionScores: null,
  });
  assert.deepEqual(result.json, { reading: "Reply text" });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => call.body.max_tokens), [60, 50, 80]);

  calls = stubProvider(() => jsonResponse({ error: "boom" }, 500));
  result = await post("/api/proactive-checkin", { emotion: "sad", durationSeconds: 12 });
  assert.deepEqual(result.json, { message: null });
  result = await post("/api/glasses-coaching", { emotion: "happy", confidence: 0.9, context: "general" });
  assert.deepEqual(result.json, { coaching: null });
  result = await post("/api/emotion-reading", {
    faceEmotion: "happy",
    faceConfidence: 0.9,
    voiceEmotion: null,
    voiceEmotionScores: null,
  });
  assert.deepEqual(result.json, { reading: null });

  calls = stubProvider(() => chatCompletion("never"));
  delete process.env.EMPATHIQ_CHAT_KEY;
  result = await post("/api/proactive-checkin", { emotion: "sad", durationSeconds: 12 });
  assert.deepEqual(result.json, { message: null });
  result = await post("/api/glasses-coaching", { emotion: "happy", confidence: 0.9, context: "general" });
  assert.deepEqual(result.json, { coaching: null });
  result = await post("/api/emotion-reading", {
    faceEmotion: "happy",
    faceConfidence: 0.9,
    voiceEmotion: null,
    voiceEmotionScores: null,
  });
  assert.deepEqual(result.json, { reading: null });
  assert.equal(calls.length, 0);
});

test("test_8_summary_routes_request_json_parse_fences_and_fallback", async () => {
  setBaseEnv();
  const id = await createSessionWithMessage("I felt calm today");
  let nextContent = "";
  const calls = stubProvider(() => chatCompletion(nextContent));
  const summaryObject = { emotions: "Steady and calm", themes: "Rest and reflection", takeaway: "Keep taking space" };
  const voiceObject = {
    emotions: "Calm throughout",
    themes: "Rest and hope",
    coherenceScore: 82,
    coherenceNote: "Signals aligned well",
    takeaway: "You are finding balance",
  };

  const summaryCases = [
    { content: "```json\n" + JSON.stringify(summaryObject) + "\n```", expected: summaryObject },
    { content: JSON.stringify(summaryObject), expected: summaryObject },
    {
      content: "this is not json",
      expected: {
        emotions: "Emotional journey recorded.",
        themes: "Conversation captured.",
        takeaway: "Every session is a step forward.",
      },
    },
  ];
  for (const item of summaryCases) {
    nextContent = item.content;
    calls.length = 0;
    const result = await post(`/api/sessions/${id}/summary`, {});
    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { summary: item.expected });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.max_tokens, 300);
    assert.deepEqual(calls[0].body.response_format, { type: "json_object" });
  }

  const voiceCases = [
    { content: "```\n" + JSON.stringify(voiceObject) + "\n```", expected: voiceObject },
    { content: JSON.stringify(voiceObject), expected: voiceObject },
    {
      content: "not valid json",
      expected: {
        emotions: "Emotional journey recorded.",
        themes: "Meaningful conversation captured.",
        coherenceScore: 75,
        coherenceNote: "Face and voice aligned",
        takeaway: "Every conversation is a step toward greater self-awareness.",
      },
    },
  ];
  for (const item of voiceCases) {
    nextContent = item.content;
    calls.length = 0;
    const result = await post(`/api/sessions/${id}/voice-summary`, {
      voiceEmotionCounts: { happy: 2 },
      faceEmotionCounts: { happy: 2 },
    });
    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { summary: item.expected });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.max_tokens, 400);
    assert.deepEqual(calls[0].body.response_format, { type: "json_object" });
  }
});

test("test_9_evi_chat_route_is_gone", async () => {
  const result = await post("/api/evi/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 404);
});

test("test_10_no_anthropic_sdk_or_key_references_in_src", () => {
  const srcDir = path.resolve(testDir, "../src");
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(full);
    }
  };
  walk(srcDir);
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text.includes("anthropic-ai/sdk"), false, file);
    assert.equal(text.includes("ANTHROPIC_API_KEY"), false, file);
  }
});

test("test_11_anthropic_key_alone_does_not_enable_chat", async () => {
  process.env.ANTHROPIC_API_KEY = "sk-ant-test-placeholder";
  const calls = stubProvider(() => chatCompletion("never"));
  const result = await post("/api/chat", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.status, 503);
  assert.match(result.json.error, /EMPATHIQ_CHAT_KEY/);
  assert.equal(calls.length, 0);
});
