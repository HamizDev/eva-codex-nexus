import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "assets", "usage.js"), "utf8");
const usage = vm.runInNewContext(source + "\n({ usageQuotaWindows, usageTokenTotals, contextUsage, composerUsageView, readEvaAccountUsage, readEvaThreadRollout })", {
  setTimeout,
  clearTimeout,
});
const plain = (value) => JSON.parse(JSON.stringify(value));

test("context gauge uses reported context and capacity independently of cumulative tokens", () => {
  assert.deepEqual(plain(usage.contextUsage({
    totalTokens: 4_000_000,
    contextUsedTokens: 25_000,
    contextWindowTokens: 100_000,
  })), { used: 25_000, capacity: 100_000, ratio: 0.25 });
  assert.equal(usage.contextUsage({ contextUsedTokens: 0, contextWindowTokens: 100 }).ratio, 0);
  assert.equal(usage.contextUsage({ contextUsedTokens: 120, contextWindowTokens: 100 }).ratio, 1.2);
  assert.equal(usage.contextUsage({ totalTokens: 20, contextWindowTokens: 100 }), null);
  assert.equal(usage.contextUsage({ contextUsedTokens: 20, contextWindowTokens: 0 }), null);
});

test("composer usage fits compact controls into the available gap", () => {
  const layouts = new Map([[27, "hidden"], [28, "icon"], [41, "icon"], [44, "count"],
    [83, "count"], [84, "compact"], [179, "compact"], [180, "full"]]);
  for (const [gap, view] of layouts) {
    assert.equal(usage.composerUsageView(gap), view);
  }

  const speedLayouts = new Map([[27, "hidden"], [28, "icon"], [82, "icon"], [84, "speed"],
    [127, "speed"], [128, "count"], [179, "count"], [180, "compact"], [303, "compact"], [304, "full"]]);
  for (const [gap, view] of speedLayouts) {
    assert.equal(usage.composerUsageView(gap, true), view);
  }
});

function messageEvent(data, source, origin) {
  const event = new Event("message");
  Object.defineProperties(event, {
    data: { value: data },
    source: { value: source },
    origin: { value: origin },
  });
  return event;
}

class FakeView extends EventTarget {
  constructor(onSend = () => {}) {
    super();
    this.location = { origin: "app://-" };
    this.crypto = { randomUUID: (() => { let id = 0; return () => `request-${++id}`; })() };
    this.sent = [];
    this.electronBridge = {
      sendMessageFromView: (payload) => {
        this.sent.push(payload);
        return onSend(payload, this);
      },
    };
  }
}

function reply(view, request, result, options = {}) {
  const response = {
    type: options.type ?? "mcp-response",
    hostId: options.hostId ?? "local",
    message: {
      id: options.id ?? request.request.id,
      result,
      error: options.error,
    },
  };
  view.dispatchEvent(messageEvent(
    response,
    options.source ?? view,
    options.origin ?? view.location.origin,
  ));
}

function desktopView(request) {
  const view = new FakeView();
  view.location = new URL("app://-/index.html");
  view.document = { scripts: [
    { type: "module", src: "app://-/assets/111.aa32.js" },
    { type: "module", src: "https://example.invalid/assets/333.cc12.js" },
  ] };
  const loads = [];
  const modules = { GaA7: {
    exports: { appServices: { appServer: { request: (payload) => request(payload, view) } } },
  } };
  const loadEntry = (src) => {
    loads.push(src);
    return { __webpack_require__: { c: modules } };
  };
  const api = vm.runInNewContext(source + `
    const getService = evaDesktopUsageService;
    evaDesktopUsageService = (view) => getService(view, loadEntry);
    ({ readEvaAccountUsage, readEvaThreadRollout })
  `, { loadEntry, setTimeout, clearTimeout });
  return { view, api, loads, modules };
}

test("desktop usage follows a changed module ID and reuses only a live service", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const { view, api, modules } = desktopView((payload, target) => {
    reply(target, payload, { thread: { id, path: "local.jsonl" } });
  });
  view.electronBridge.sendMessageFromView = () => assert.fail("unexpected legacy IPC");
  let probes = 0;
  const live = modules.GaA7;
  modules.GaA7 = { exports: { get appServices() {
    probes++;
    throw new Error("module still initializing");
  } } };
  modules.incomplete = { exports: { appServices: { appServer: {} } } };
  modules.J3me = live;
  const read = () => api.readEvaThreadRollout(view, new AbortController().signal, id);
  assert.equal(await read(), "local.jsonl");
  assert.equal(await read(), "local.jsonl");
  assert.equal(probes, 1);

  modules.J3me = { exports: {} };
  modules.next = { exports: { appServices: { appServer: {
    request(payload) { reply(view, payload, { thread: { id, path: "next.jsonl" } }); },
  } } } };
  assert.equal(await read(), "next.jsonl");
});

test("desktop usage accepts both local window messages and direct responses, disposing replies", async () => {
  let disposed = 0;
  const calls = [];
  const { view, api, loads } = desktopView((payload, target) => {
    calls.push(payload);
    if (payload.request.method === "account/rateLimits/read") {
      reply(target, payload, { rateLimits: { primary: { usedPercent: 12 } } });
      return;
    }
    return {
      type: "mcp-response", hostId: "local",
      message: { id: payload.request.id, result: { summary: { lifetimeTokens: 51 } } },
      [Symbol.dispose]() { disposed++; },
    };
  });
  const result = await api.readEvaAccountUsage(view, new AbortController().signal);
  assert.equal(result.quotas[0].remaining, 88);
  assert.equal(result.tokens.lifetimeTokens, 51);
  assert.equal(disposed, 1);
  assert.deepEqual(calls.map((call) => call.request.method).sort(), ["account/rateLimits/read", "account/usage/read"]);
  assert.ok(calls.every((call) => call.hostId === "local" && call.source === "account"));
  assert.deepEqual([...new Set(loads)], ["app://-/assets/111.aa32.js"]);
  assert.equal(view.sent.length, 0);
});

test("desktop thread reads normalize only local IDs and reject a mismatched direct response", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const calls = [];
  const { view, api } = desktopView((payload, target) => {
    calls.push(payload);
    setImmediate(() => reply(target, payload, { thread: { id, path: "local.jsonl" } }));
    return { type: "mcp-response", hostId: "other",
      message: { id: payload.request.id, result: { thread: { id, path: "other.jsonl" } } } };
  });
  const read = (value) => api.readEvaThreadRollout(view, new AbortController().signal, value);
  assert.equal(await read("remote:" + id), null);
  assert.equal(await read("local:local:" + id), null);
  assert.equal(await read("local:" + id), "local.jsonl");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].request.method, "thread/read");
  assert.equal(calls[0].source, "thread");
  assert.deepEqual(plain(calls[0].request.params), { threadId: id, includeTurns: false });
});

test("desktop usage cancels during lookup and never duplicates a rejected request via legacy IPC", async () => {
  const calls = [];
  const { view, api } = desktopView((payload) => {
    calls.push(payload);
    throw new Error("Unavailable");
  });
  const controller = new AbortController();
  const pending = api.readEvaAccountUsage(view, controller.signal);
  controller.abort();
  assert.deepEqual(plain(await pending), { quotas: null, tokens: null });
  assert.equal(calls.length, 0);
  assert.deepEqual(plain(await api.readEvaAccountUsage(view, new AbortController().signal)), { quotas: null, tokens: null });
  assert.equal(calls.length, 2);
  assert.equal(view.sent.length, 0);
});

test("weekly-only rate-limit response is retained as the primary quota window", () => {
  assert.deepEqual(plain(usage.usageQuotaWindows({
    rateLimitsByLimitId: {
      codex: {
        primary: { usedPercent: 27, windowDurationMins: 10080, resetsAt: 1_796_000_000 },
      },
    },
  })), [{ remaining: 73, minutes: 10080, resetsAt: 1_796_000_000 }]);
});

test("quota windows map duration and reset data, sort buckets, and tolerate missing fields", () => {
  const windows = plain(usage.usageQuotaWindows({
    rateLimitsByLimitId: {
      codex: {
        primary: { usedPercent: 150, windowDurationMins: 300, resetsAt: -1 },
        secondary: { usedPercent: 12.4, windowDurationMins: 60, resetsAt: 1_796_000_000 },
      },
    },
  }));
  assert.deepEqual(windows, [
    { remaining: 88, minutes: 60, resetsAt: 1_796_000_000 },
    { remaining: 0, minutes: 300, resetsAt: null },
  ]);
  assert.deepEqual(plain(usage.usageQuotaWindows({})), []);
  assert.deepEqual(plain(usage.usageQuotaWindows({
    rateLimits: { limitId: "other", primary: { usedPercent: 5, windowDurationMins: 60 } },
  })), []);
  assert.deepEqual(plain(usage.usageQuotaWindows({
    rateLimits: { limitId: "codex", primary: { usedPercent: 5 } },
  })), [{ remaining: 95, minutes: null, resetsAt: null }]);
});

test("token totals preserve zero and select the latest valid daily bucket", () => {
  assert.deepEqual(plain(usage.usageTokenTotals({
    summary: { lifetimeTokens: 0 },
    dailyUsageBuckets: [
      { startDate: "2026-12-05", tokens: 0 },
      { startDate: "2026-12-01", tokens: 900 },
      { startDate: "invalid", tokens: 50 },
      { startDate: "2026-12-06", tokens: -1 },
    ],
  })), {
    lifetimeTokens: 0,
    latestDay: { date: "2026-12-05", tokens: 0 },
  });
  assert.deepEqual(plain(usage.usageTokenTotals({
    summary: { lifetimeTokens: 12345 },
    dailyUsageBuckets: [],
  })), { lifetimeTokens: 12345, latestDay: null });
  assert.deepEqual(plain(usage.usageTokenTotals({
    summary: { lifetimeTokens: -1 },
    dailyUsageBuckets: null,
  })), { lifetimeTokens: null, latestDay: null });
});

test("usage bridge sends only two readonly requests and accepts matching local same-origin replies", async () => {
  const view = new FakeView((request, target) => {
    queueMicrotask(() => {
      const quotaResult = {
        rateLimitsByLimitId: {
          codex: { primary: { usedPercent: 20, windowDurationMins: 10080 } },
        },
      };
      const tokenResult = { summary: { lifetimeTokens: 42 }, dailyUsageBuckets: [] };
      reply(target, request, request.request.method === "account/rateLimits/read" ? quotaResult : tokenResult);
    });
    return Promise.resolve();
  });

  const result = await usage.readEvaAccountUsage(view, new AbortController().signal);
  assert.deepEqual(view.sent.map((entry) => entry.request.method).sort(), [
    "account/rateLimits/read",
    "account/usage/read",
  ]);
  assert.equal(view.sent.length, 2);
  for (const entry of view.sent) {
    assert.equal(entry.type, "mcp-request");
    assert.equal(entry.hostId, "local");
    assert.equal(entry.request.id.startsWith("eva-usage:"), true);
  }
  assert.deepEqual(plain(result), {
    quotas: [{ remaining: 80, minutes: 10080, resetsAt: null }],
    tokens: { lifetimeTokens: 42, latestDay: null },
  });
});

test("usage bridge ignores unrelated source, origin, host, type, and request IDs", async () => {
  const view = new FakeView((request, target) => {
    queueMicrotask(() => {
      const decoy = { summary: { lifetimeTokens: 999 } };
      reply(target, request, decoy, { id: "some-other-request" });
      reply(target, request, decoy, { source: {} });
      reply(target, request, decoy, { origin: "https://example.invalid" });
      reply(target, request, decoy, { hostId: "remote" });
      reply(target, request, decoy, { type: "mcp-request" });
    });
    return Promise.resolve();
  });
  const controller = new AbortController();
  const pending = usage.readEvaAccountUsage(view, controller.signal);
  queueMicrotask(() => controller.abort());
  const result = await pending;
  assert.deepEqual(plain(result), { quotas: null, tokens: null });
  assert.equal(view.sent.length, 2);
});

test("usage bridge resolves unavailable or aborted reads without account access", async () => {
  const noBridge = new FakeView();
  delete noBridge.electronBridge;
  assert.deepEqual(plain(await usage.readEvaAccountUsage(noBridge, new AbortController().signal)), {
    quotas: null,
    tokens: null,
  });
  assert.equal(noBridge.sent.length, 0);

  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  const abortedView = new FakeView();
  assert.deepEqual(plain(await usage.readEvaAccountUsage(abortedView, alreadyAborted.signal)), {
    quotas: null,
    tokens: null,
  });
  assert.equal(abortedView.sent.length, 0);

  const rejectedView = new FakeView(() => Promise.reject(new Error("bridge unavailable")));
  assert.deepEqual(plain(await usage.readEvaAccountUsage(rejectedView, new AbortController().signal)), {
    quotas: null,
    tokens: null,
  });
  assert.equal(rejectedView.sent.length, 2);
});

test("composer usage resolves only the current thread's metadata without requesting its turns", async () => {
  const threadId = "00000000-0000-4000-8000-000000000001";
  const filePath = "/codex/sessions/rollout-test.jsonl";
  const view = new FakeView((request, target) => {
    queueMicrotask(() => reply(target, request, { thread: { id: threadId, path: filePath } }));
  });
  const path = await usage.readEvaThreadRollout(view, new AbortController().signal, threadId);
  assert.equal(path, filePath);
  assert.equal(view.sent.length, 1);
  assert.equal(view.sent[0].request.method, "thread/read");
  assert.deepEqual(plain(view.sent[0].request.params), { threadId, includeTurns: false });

  const otherThread = new FakeView((request, target) => {
    queueMicrotask(() => reply(target, request, { thread: { id: "different-thread", path: filePath } }));
  });
  assert.equal(await usage.readEvaThreadRollout(otherThread, new AbortController().signal, threadId), null);
});
