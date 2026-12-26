import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, unlink, writeFile, appendFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createThreadUsageReader } from "../thread-usage.mjs";

const THREAD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_THREAD_ID = "22222222-2222-4222-8222-222222222222";

async function fixture(t) {
  const temp = await mkdtemp(path.join(os.tmpdir(), "eva-thread-usage-"));
  const home = path.join(temp, "codex-home");
  const sessions = path.join(home, "sessions");
  const archived = path.join(home, "archived_sessions");
  await mkdir(sessions, { recursive: true });
  await mkdir(archived, { recursive: true });
  t.after(() => rm(temp, { recursive: true, force: true }));
  return { temp, home, sessions, archived, readUsage: createThreadUsageReader(home) };
}

function sessionMeta(id = THREAD_ID) {
  return JSON.stringify({ type: "session_meta", payload: { id } });
}

function tokenCount(total, input, cached, extra = {}, infoFields = {}) {
  const totalTokenUsage = { total_tokens: total, ...extra };
  if (input !== undefined) totalTokenUsage.input_tokens = input;
  if (cached !== undefined) totalTokenUsage.cached_input_tokens = cached;
  return JSON.stringify({
    type: "event_msg",
    payload: { type: "token_count", info: { total_token_usage: totalTokenUsage, ...infoFields } },
  });
}

function assistantOutput(id, overrides = {}) {
  return JSON.stringify({
    type: "event_msg",
    payload: {
      type: "item_completed",
      thread_id: THREAD_ID,
      turn_id: "turn-current",
      item: { type: "AgentMessage", id, content: [{ text: "正文与计量无关" }] },
      content_token_count: 120,
      started_at_ms: 1000,
      completed_at_ms: 3000,
      ...overrides,
    },
  });
}

test("uses native output counts and per-message durations for the latest turn", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const newest = assistantOutput("second", { content_token_count: 180, started_at_ms: 121_000, completed_at_ms: 125_000 });
  await writeFile(file, [
    sessionMeta(),
    assistantOutput("old", { turn_id: "turn-before", content_token_count: 999 }),
    assistantOutput("first"),
    assistantOutput("subagent", { thread_id: OTHER_THREAD_ID, content_token_count: 999 }),
    newest,
    newest,
    tokenCount(52_000, 50_000, 47_000),
    "",
  ].join("\n"));
  const expected = { tokens: 180, durationMs: 4000, latest: 45, peak: 60, average: 50, rates: [60, 45] };
  const first = await readUsage(file, THREAD_ID);
  assert.deepEqual(first.outputSpeed, expected);
  first.outputSpeed.rates.push(999);
  assert.deepEqual((await readUsage(file, THREAD_ID)).outputSpeed, expected);
});

test("omits speed when the newest message lacks native tokens or timing", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  for (const fields of [
    { content_token_count: undefined },
    { content_token_count: 0 },
    { started_at_ms: undefined },
    { completed_at_ms: 1000 },
    { completed_at_ms: 1099 },
    { content_token_count: 20_001 },
  ]) {
    await writeFile(file, [
      sessionMeta(),
      assistantOutput("first"),
      assistantOutput("newest", fields),
      tokenCount(52_000, 50_000, 47_000),
      "",
    ].join("\n"));
    assert.deepEqual(await readUsage(file, THREAD_ID), {
      totalTokens: 52_000, inputTokens: 50_000, cachedInputTokens: 47_000,
    });
  }
});

test("updates speed after the completed output record is fully appended", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const next = assistantOutput("second", { turn_id: "turn-next", content_token_count: 75 });
  await writeFile(file, [sessionMeta(), tokenCount(52_000, 50_000, 47_000), assistantOutput("first"), next.slice(0, -1)].join("\n"));
  assert.equal((await readUsage(file, THREAD_ID)).outputSpeed.latest, 60);
  await appendFile(file, `${next.slice(-1)}\n`);
  assert.deepEqual((await readUsage(file, THREAD_ID)).outputSpeed, {
    tokens: 75, durationMs: 2000, latest: 37.5, peak: 37.5, average: 37.5, rates: [37.5],
  });
});

test("returns the latest valid cumulative token snapshot without summing earlier snapshots", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  await writeFile(file, [
    sessionMeta(),
    tokenCount(100, 80, 20),
    tokenCount(145, 120, 32),
    "",
  ].join("\n"));

  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 145,
    inputTokens: 120,
    cachedInputTokens: 32,
  });
  assert.deepEqual(await readUsage(path.toNamespacedPath(file), THREAD_ID), {
    totalTokens: 145,
    inputTokens: 120,
    cachedInputTokens: 32,
  });
});

test("reads output tokens and a reported context window separately from cumulative session usage", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const snapshot = tokenCount(431_000_000, 425_000_000, 406_750_000, { output_tokens: 6_000_000 }, {
    last_token_usage: {
      input_tokens: 270_000,
      cached_input_tokens: 256_000,
      output_tokens: 3_400,
      reasoning_output_tokens: 1_000,
      total_tokens: 273_400,
    },
    model_context_window: 512_000,
  });
  await writeFile(file, `${sessionMeta()}\n${snapshot}\n`);

  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 431_000_000,
    inputTokens: 425_000_000,
    cachedInputTokens: 406_750_000,
    outputTokens: 6_000_000,
    contextUsedTokens: 273_400,
    contextWindowTokens: 512_000,
  });
});

test("does not infer context from cumulative totals or combine fields from different snapshots", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const contextInfo = { last_token_usage: { total_tokens: 123_000 }, model_context_window: 512_000 };
  await writeFile(file, `${sessionMeta()}\n${tokenCount(1_000_000, 900_000, 800_000, { output_tokens: 100_000 }, contextInfo)}\n`);
  assert.equal((await readUsage(file, THREAD_ID)).contextUsedTokens, 123_000);

  const invalidFields = [
    [{ model_context_window: 512_000 }, -1],
    [{ last_token_usage: { total_tokens: 123_000 } }, "100000"],
    [{ ...contextInfo, last_token_usage: { total_tokens: -1 } }, 1.5],
    [{ ...contextInfo, last_token_usage: { total_tokens: Number.MAX_SAFE_INTEGER + 1 } }, Number.MAX_SAFE_INTEGER + 1],
    [{ ...contextInfo, model_context_window: 0 }, null],
    [{ ...contextInfo, model_context_window: 512_000.5 }, undefined],
    [{ ...contextInfo, model_context_window: "512000" }, undefined],
  ];
  for (const [infoFields, outputTokens] of invalidFields) {
    await appendFile(file, `${tokenCount(2_000_000, 1_800_000, 1_600_000, { output_tokens: outputTokens }, infoFields)}\n`);
    assert.deepEqual(await readUsage(file, THREAD_ID), {
      totalTokens: 2_000_000,
      inputTokens: 1_800_000,
      cachedInputTokens: 1_600_000,
    });
  }
});

test("uses reduced context after compaction while cumulative tokens keep increasing", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  function snapshot(total, used) {
    return tokenCount(total, total, 0, { output_tokens: 0 }, {
      last_token_usage: { total_tokens: used }, model_context_window: 512_000,
    });
  }
  await writeFile(file, `${sessionMeta()}\n${snapshot(600_000, 500_000)}\n`);
  assert.equal((await readUsage(file, THREAD_ID)).contextUsedTokens, 500_000);

  await appendFile(file, `${snapshot(610_000, 32_000)}\n`);
  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 610_000,
    inputTokens: 610_000,
    cachedInputTokens: 0,
    outputTokens: 0,
    contextUsedTokens: 32_000,
    contextWindowTokens: 512_000,
  });

  await appendFile(file, `${snapshot(610_000, 0)}\n`);
  assert.equal((await readUsage(file, THREAD_ID)).contextUsedTokens, 0);
});

test("re-reads a rollout when its size changes and keeps omitted input counts null", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  await writeFile(file, `${sessionMeta()}\n${tokenCount(30, undefined, undefined)}\n`);

  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 30,
    inputTokens: null,
    cachedInputTokens: null,
  });

  await appendFile(file, `${tokenCount(42, 35, 7)}\n`);
  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 42,
    inputTokens: 35,
    cachedInputTokens: 7,
  });
});

test("ignores a partial final JSONL record and falls back to the latest complete snapshot", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  await writeFile(file, `${sessionMeta()}\n${tokenCount(77, 60, 12)}\n${tokenCount(999, 900, 800).slice(0, -5)}`);

  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 77,
    inputTokens: 60,
    cachedInputTokens: 12,
  });
});

test("scans backward across chunks and preserves UTF-8 in a split token-count record", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const largeLatestSnapshot = tokenCount(8_765, 7_654, 1_234, { note: "同步🛠️".repeat(6_000) });
  await writeFile(file, `${sessionMeta()}\n${tokenCount(100, 80, 20)}\n${largeLatestSnapshot}\n`);

  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 8_765,
    inputTokens: 7_654,
    cachedInputTokens: 1_234,
  });
});

test("a large Codex compaction keeps the latest real speed and the new context snapshot", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const compacted = JSON.stringify({
    timestamp: "2026-12-26T00:00:00.000Z", ordinal: 23, type: "compacted",
    payload: { message: "x".repeat(2 * 1024 * 1024), replacement_history: [JSON.parse(assistantOutput("copy"))] },
  });
  const after = tokenCount(4000, 3500, 2000, {}, {
    last_token_usage: { total_tokens: 50 }, model_context_window: 512_000,
  });
  await writeFile(file, [
    sessionMeta(), assistantOutput("original", { content_token_count: 92 }), compacted, after, "",
  ].join("\n"));
  const usage = await readUsage(file, THREAD_ID);
  assert.equal(usage.contextUsedTokens, 50);
  assert.deepEqual(usage.outputSpeed?.rates, [46]);
  await appendFile(file, assistantOutput("later", { content_token_count: 37 }) + "\n");
  assert.equal((await readUsage(file, THREAD_ID)).outputSpeed.latest, 18.5);
});

test("large ordinary records cannot extend the metering window with nested compaction data", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const large = JSON.stringify({
    type: "response_item", payload: { type: "compacted", data: "x".repeat(2 * 1024 * 1024) },
  });
  await writeFile(file, [
    sessionMeta(), assistantOutput("old"), large, tokenCount(200, 100, 10), "",
  ].join("\n"));
  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 200, inputTokens: 100, cachedInputTokens: 10,
  });
});

test("compaction never expands the read beyond the bounded tail or consumes a partial record", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const block = JSON.stringify({ type: "compacted", payload: { message: "x".repeat(1024 * 1024) } });
  await writeFile(file, [sessionMeta(), assistantOutput("old"), ...Array(8).fill(block),
    tokenCount(2400, 1900, 700), assistantOutput("pending")].join("\n"));
  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 2400, inputTokens: 1900, cachedInputTokens: 700,
  });
  await appendFile(file, "\n");
  assert.equal((await readUsage(file, THREAD_ID)).outputSpeed.latest, 60);
});

test("rejects mismatched session metadata even when the filename matches", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  await writeFile(file, `${sessionMeta(OTHER_THREAD_ID)}\n${tokenCount(10, 9, 4)}\n`);

  assert.equal(await readUsage(file, THREAD_ID), null);
});

test("accepts a compatible headerless log only when its basename has the exact thread suffix", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const matchingFile = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  const unrelatedFile = path.join(sessions, "rollout-unrelated.jsonl");
  await writeFile(matchingFile, `${tokenCount(55, 44, 11)}\n`);
  await writeFile(unrelatedFile, `${tokenCount(66, 50, 10)}\n`);

  assert.deepEqual(await readUsage(matchingFile, THREAD_ID), {
    totalTokens: 55,
    inputTokens: 44,
    cachedInputTokens: 11,
  });
  assert.equal(await readUsage(unrelatedFile, THREAD_ID), null);
});

test("rejects invalid identifiers, relative paths, traversal, and files outside the Codex sessions roots", async (t) => {
  const { temp, sessions, readUsage } = await fixture(t);
  const outside = path.join(temp, `rollout-${THREAD_ID}.jsonl`);
  const nonRollout = path.join(sessions, `${THREAD_ID}.jsonl`);
  await writeFile(outside, `${sessionMeta()}\n${tokenCount(9, 8, 2)}\n`);
  await writeFile(nonRollout, `${sessionMeta()}\n${tokenCount(9, 8, 2)}\n`);

  assert.equal(await readUsage(path.join(sessions, `${THREAD_ID}.jsonl`), "not-a-uuid"), null);
  assert.equal(await readUsage(`${path.join(sessions, `${THREAD_ID}.jsonl`)}.relative`, THREAD_ID), null);
  assert.equal(await readUsage(path.join(sessions, "..", path.basename(outside)), THREAD_ID), null);
  assert.equal(await readUsage(outside, THREAD_ID), null);
  assert.equal(await readUsage(nonRollout, THREAD_ID), null);
});

test("rejects symlink escape from an allowed sessions directory", async (t) => {
  const { temp, sessions, readUsage } = await fixture(t);
  const outsideDir = path.join(temp, "outside-folder");
  const outside = path.join(outsideDir, `rollout-${THREAD_ID}.jsonl`);
  const link = path.join(sessions, "escaped-folder");
  const linkedRollout = path.join(link, `rollout-${THREAD_ID}.jsonl`);
  await mkdir(outsideDir);
  await writeFile(outside, `${sessionMeta()}\n${tokenCount(21, 18, 8)}\n`);
  try {
    await symlink(outsideDir, link, process.platform === "win32" ? "junction" : "dir");
  } catch (error) {
    if (["EPERM", "EACCES", "UNKNOWN"].includes(error?.code)) {
      t.skip(`The test host does not allow fixture junction creation (${error.code})`);
      return;
    }
    throw error;
  }

  try {
    assert.equal(await readUsage(linkedRollout, THREAD_ID), null);
  } finally {
    await unlink(link);
  }
});

test("reads archived sessions and rejects malformed or non-cumulative token totals", async (t) => {
  const { archived, readUsage } = await fixture(t);
  const file = path.join(archived, `rollout-${THREAD_ID}.jsonl`);
  await writeFile(file, [
    sessionMeta(),
    tokenCount(-1, 20, 5),
    JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: {} } }),
    tokenCount(0, 0, 0),
    "",
  ].join("\n"));

  assert.deepEqual(await readUsage(file, THREAD_ID), {
    totalTokens: 0,
    inputTokens: 0,
    cachedInputTokens: 0,
  });
});

test("does not expose transcript records as usage", async (t) => {
  const { sessions, readUsage } = await fixture(t);
  const file = path.join(sessions, `rollout-${THREAD_ID}.jsonl`);
  await writeFile(file, [
    sessionMeta(),
    JSON.stringify({ type: "response_item", payload: { role: "assistant", content: "secret text" } }),
    "",
  ].join("\n"));

  assert.equal(await readUsage(file, THREAD_ID), null);
});
