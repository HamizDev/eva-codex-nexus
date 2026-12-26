import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAIL_LIMIT = 2 * 1024 * 1024;
const SCAN_LIMIT = 8 * 1024 * 1024;
const READ_CHUNK = 32 * 1024;
const COMPACTION_HEADER = /^\s*\{\s*(?:"timestamp"\s*:\s*"[^"]*"\s*,\s*)?(?:"ordinal"\s*:\s*\d+\s*,\s*)?"type"\s*:\s*"compacted"\s*[,}]/;
const CACHE_LIMIT = 24;
const MAX_HEADER_BYTES = 64 * 1024;
const OUTPUT_SAMPLE_LIMIT = 12;
const MIN_OUTPUT_DURATION_MS = 100;
const MAX_OUTPUT_TOKENS_PER_SECOND = 10_000;

function isWithin(child, root) {
  const relative = path.relative(root, child);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function hasParentSegment(value) {
  return value.split(/[\\/]+/).includes("..");
}

function normalizeExtendedWindowsPath(value) {
  if (process.platform !== "win32") return value;
  if (/^\\\\\?\\[a-z]:\\/i.test(value)) return value.slice(4);
  if (/^\\\\\?\\unc\\/i.test(value)) return `\\\\${value.slice(8)}`;
  return value;
}

function fileSignature(details) {
  return `${details.size}:${details.mtimeMs}:${details.ctimeMs}:${details.ino ?? ""}`;
}

function safeCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function parseUsageEvent(line) {
  if (!/"type"\s*:\s*"(?:token_count|AgentMessage|task_started)"/.test(line)) return null;
  try {
    const record = JSON.parse(line);
    return record?.type === "event_msg" ? record.payload : null;
  } catch {
    return null;
  }
}

function tokenUsage(info) {
  const totals = info?.total_token_usage;
  const totalTokens = safeCount(totals?.total_tokens);
  if (totalTokens === null) return null;

  const usage = {
    totalTokens,
    inputTokens: safeCount(totals?.input_tokens),
    cachedInputTokens: safeCount(totals?.cached_input_tokens),
  };
  const outputTokens = safeCount(totals?.output_tokens);
  if (outputTokens !== null) usage.outputTokens = outputTokens;

  const contextUsedTokens = safeCount(info?.last_token_usage?.total_tokens);
  const contextWindowTokens = safeCount(info?.model_context_window);
  if (contextUsedTokens !== null && contextWindowTokens !== null && contextWindowTokens > 0) {
    usage.contextUsedTokens = contextUsedTokens;
    usage.contextWindowTokens = contextWindowTokens;
  }
  return usage;
}

function outputSample(event) {
  const tokens = safeCount(event.content_token_count);
  const start = safeCount(event.started_at_ms);
  const end = safeCount(event.completed_at_ms);
  if (!(tokens > 0) || !(start > 0) || end === null) return null;
  const durationMs = end - start;
  // Completion timestamps alone cannot tell whether a very short burst
  // represents paced output. Keep these samples out of the speed statistics.
  if (durationMs < MIN_OUTPUT_DURATION_MS || tokens * 1000 / durationMs > MAX_OUTPUT_TOKENS_PER_SECOND) return null;
  return { tokens, durationMs };
}

function withOutputSpeed(usage, newestFirst) {
  if (!usage || newestFirst.length === 0) return usage;
  const rates = newestFirst.map(({ tokens, durationMs }) => tokens / (durationMs / 1000));
  const tokens = newestFirst.reduce((sum, sample) => sum + sample.tokens, 0);
  const durationMs = newestFirst.reduce((sum, sample) => sum + sample.durationMs, 0);
  return {
    ...usage,
    outputSpeed: {
      ...newestFirst[0],
      latest: rates[0],
      peak: Math.max(...rates),
      average: tokens / (durationMs / 1000),
      rates: rates.reverse(),
    },
  };
}

async function readAt(handle, position, length) {
  if (length <= 0) return Buffer.alloc(0);
  const buffer = Buffer.allocUnsafe(length);
  let offset = 0;
  while (offset < length) {
    const result = await handle.read(buffer, offset, length - offset, position + offset);
    if (result.bytesRead <= 0) return null;
    offset += result.bytesRead;
  }
  return buffer;
}

async function readFirstLine(handle, size) {
  const length = Math.min(size, MAX_HEADER_BYTES);
  const buffer = await readAt(handle, 0, length);
  if (buffer === null) return null;

  const newline = buffer.indexOf(0x0a);
  if (newline < 0 && size > length) return null;
  let line = buffer.subarray(0, newline < 0 ? buffer.length : newline).toString("utf8");
  if (line.charCodeAt(0) === 0xfeff) line = line.slice(1);
  return line.endsWith("\r") ? line.slice(0, -1) : line;
}

// Context compaction can write several MiB of replacement history in a single
// line. Skip its payload, but cap total I/O even for malformed or giant logs.
async function* recentUsageEvents(handle, size) {
  const start = Math.max(0, size - SCAN_LIMIT);
  let remaining = TAIL_LIMIT;
  let partial = true;
  const parts = [];
  let length = 0;
  for (let end = size; end > start && remaining > 0;) {
    const chunkStart = Math.max(start, end - READ_CHUNK);
    const chunk = await readAt(handle, chunkStart, end - chunkStart);
    if (chunk === null) throw new Error("Rollout changed during read");
    end = chunkStart;

    for (let right = chunk.length; right > 0;) {
      const newline = chunk.lastIndexOf(0x0a, right - 1);
      const part = chunk.subarray(newline + 1, right);
      length += part.length;
      if (!partial && part.length) parts.push(part);
      if (newline < 0 && chunkStart > 0) break;
      right = newline;

      if (partial) {
        // Only a newline commits a JSONL record.
        partial = false;
        remaining -= length;
      } else {
        parts.reverse();
        const compacted = length >= READ_CHUNK &&
          COMPACTION_HEADER.test(Buffer.concat(parts, 192).toString("utf8"));
        if (!compacted) {
          remaining -= length + 1;
          if (remaining < 0) return;
          const line = parts.length === 1 ? parts[0] : Buffer.concat(parts, length);
          if (line.includes('"event_msg"')) {
            const event = parseUsageEvent(line.toString("utf8"));
            if (event) yield event;
          }
        }
      }
      parts.length = 0;
      length = 0;
      if (remaining <= 0) return;
    }
  }
}

async function readLatestUsage(handle, size, threadId) {
  let usage = null;
  let speedTurn = null;
  let speedComplete = false;
  const samples = [];
  const sampledItems = new Set();
  for await (const event of recentUsageEvents(handle, size)) {
    if (!usage && event.type === "token_count") usage = tokenUsage(event.info);
    if (!speedComplete && event.type === "item_completed" && event.item?.type === "AgentMessage" &&
      typeof event.thread_id === "string" && event.thread_id.toLowerCase() === threadId &&
      typeof event.turn_id === "string" && event.turn_id && typeof event.item.id === "string" && event.item.id) {
      if (speedTurn && event.turn_id !== speedTurn) {
        speedComplete = true;
      } else if (!sampledItems.has(event.item.id)) {
        speedTurn = event.turn_id;
        sampledItems.add(event.item.id);
        const sample = outputSample(event);
        if (sample) samples.push(sample);
        // Missing timing on the newest output must not promote an older one.
        if (samples.length === 0 || samples.length >= OUTPUT_SAMPLE_LIMIT) speedComplete = true;
      }
    }
    if (speedTurn && event.type === "task_started" && event.turn_id === speedTurn) speedComplete = true;
    if (usage && speedComplete) break;
  }
  return withOutputSpeed(usage, samples);
}

function headerMatches(line, threadId) {
  if (!line) return { found: false, valid: true };
  let record;
  try {
    record = JSON.parse(line);
  } catch {
    // A damaged header must not be trusted as a valid legacy header.
    const looksLikeSessionMeta = /["']type["']\s*:\s*["']session_meta["']/.test(line);
    return { found: looksLikeSessionMeta, valid: !looksLikeSessionMeta };
  }

  if (record?.type !== "session_meta") return { found: false, valid: true };
  const id = record?.payload?.id;
  return {
    found: true,
    valid: typeof id === "string" && UUID_PATTERN.test(id) && id.toLowerCase() === threadId.toLowerCase(),
  };
}

function basenameMatches(filePath, threadId) {
  const name = path.basename(filePath, path.extname(filePath)).toLowerCase();
  const id = threadId.toLowerCase();
  return name === id || name.endsWith(`-${id}`);
}

/**
 * Creates a bounded, read-only reader for a single thread's Codex rollout.
 * The returned function accepts only current-thread metadata paths under the
 * Codex sessions directories and returns the newest cumulative token snapshot
 * with reported context usage and completed assistant-output timing when available.
 */
export function createThreadUsageReader(codexHome) {
  const cache = new Map();
  const validHome = typeof codexHome === "string" && path.isAbsolute(codexHome);
  const homePath = validHome ? path.resolve(codexHome) : null;
  const homePromise = validHome
    ? (async () => {
      let realHome;
      try {
        realHome = await realpath(homePath);
      } catch {
        return null;
      }
      return realHome;
    })()
    : Promise.resolve(null);
  const cachedRoots = new Map();

  async function allowedRoots() {
    const realHome = await homePromise;
    if (!realHome) return { home: null, roots: [] };

    for (const folder of ["sessions", "archived_sessions"]) {
      if (!cachedRoots.has(folder)) {
        try {
          const candidate = await realpath(path.join(realHome, folder));
          if (isWithin(candidate, realHome)) cachedRoots.set(folder, candidate);
        } catch {
          // Retry on a later call: first-run Codex homes may not have logs yet.
        }
      }
    }
    return { home: realHome, roots: [...cachedRoots.values()] };
  }

  return async function readCurrentThreadUsage(filePath, threadId) {
    if (typeof filePath !== "string") return null;
    const normalizedPath = normalizeExtendedWindowsPath(filePath);
    if (!path.isAbsolute(normalizedPath) || hasParentSegment(normalizedPath)) return null;
    if (typeof threadId !== "string" || !UUID_PATTERN.test(threadId)) return null;
    if (path.extname(normalizedPath).toLowerCase() !== ".jsonl") return null;

    let handle;
    try {
      const { home, roots } = await allowedRoots();
      if (!home || roots.length === 0) return null;

      const requestedPath = path.resolve(normalizedPath);
      const requestedName = path.basename(requestedPath);
      if (!/^rollout-.+\.jsonl$/i.test(requestedName)) return null;
      const lexicalRoots = [path.join(homePath, "sessions"), path.join(homePath, "archived_sessions")];
      if (!lexicalRoots.some((root) => isWithin(requestedPath, root))) return null;

      const realFile = await realpath(requestedPath);
      if (path.extname(realFile).toLowerCase() !== ".jsonl") return null;
      if (!roots.some((root) => isWithin(realFile, root))) return null;

      const details = await stat(realFile);
      if (!details.isFile() || !Number.isSafeInteger(details.size) || details.size < 0) return null;

      const key = `${process.platform === "win32" ? realFile.toLowerCase() : realFile}\0${threadId.toLowerCase()}`;
      const signature = fileSignature(details);
      const cached = cache.get(key);
      if (cached?.signature === signature) {
        cache.delete(key);
        cache.set(key, cached);
        return structuredClone(cached.value);
      }

      handle = await open(realFile, "r");
      const openedDetails = await handle.stat();
      if (!openedDetails.isFile() || fileSignature(openedDetails) !== signature) return null;

      const firstLine = await readFirstLine(handle, details.size);
      if (firstLine === null) return null;
      const identity = headerMatches(firstLine, threadId);
      if (!identity.valid || (!identity.found && !basenameMatches(realFile, threadId))) return null;

      const value = await readLatestUsage(handle, details.size, threadId.toLowerCase());

      const finalDetails = await handle.stat();
      if (fileSignature(finalDetails) !== signature) return null;

      cache.set(key, { signature, value });
      while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
      return structuredClone(value);
    } catch {
      return null;
    } finally {
      try {
        await handle?.close();
      } catch {
        // Ignore close errors after a read failure.
      }
    }
  };
}
