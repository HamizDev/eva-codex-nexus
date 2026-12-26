function usageQuotaWindows(result) {
  const fallback = result.rateLimits;
  const snapshot = result.rateLimitsByLimitId?.codex ??
    (fallback?.limitId === "codex" ||
      (fallback?.limitId == null && (fallback?.limitName == null || fallback.limitName === "codex"))
      ? fallback
      : null);
  return [snapshot?.primary, snapshot?.secondary]
    .filter((window) => Number.isFinite(window?.usedPercent))
    .map((window) => ({
      remaining: Math.round(Math.min(100, Math.max(0, 100 - window.usedPercent))),
      minutes: Number.isSafeInteger(window.windowDurationMins) && window.windowDurationMins > 0
        ? window.windowDurationMins : null,
      resetsAt: Number.isSafeInteger(window.resetsAt) && window.resetsAt > 0 && window.resetsAt <= 8.64e12
        ? window.resetsAt : null,
    }))
    .sort((left, right) => (left.minutes ?? Infinity) - (right.minutes ?? Infinity));
}

function usageTokenTotals(result) {
  const validCount = (value) => Number.isSafeInteger(value) && value >= 0;
  const total = result.summary?.lifetimeTokens;
  let latestDay = null;
  for (const day of Array.isArray(result.dailyUsageBuckets) ? result.dailyUsageBuckets : []) {
    if (typeof day?.startDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day.startDate) || !validCount(day.tokens)) continue;
    if (!latestDay || day.startDate > latestDay.date) {
      latestDay = { date: day.startDate, tokens: day.tokens };
    }
  }
  return { lifetimeTokens: validCount(total) ? total : null, latestDay };
}

// Module IDs change between Codex builds. Remember the lookup, not the service:
// the desktop app can replace its exports during initialization or a reload.
const evaUsageModuleIds = new WeakMap();

function evaCachedUsageServer(modules, id) {
  try {
    const api = modules[id]?.exports;
    if (!api || !Object.hasOwn(api, "appServices")) return null;
    const server = api.appServices?.appServer;
    return typeof server?.request === "function" ? server : null;
  } catch {
    // An export getter can throw while its module is still initializing.
    return null;
  }
}

// Only inspect the local desktop entry's loaded modules. Never run factories
// or discover services on a website inside the embedded browser.
async function evaDesktopUsageService(view, load = (src) => import(src)) {
  if (view.location?.protocol !== "app:" || view.location.host !== "-" || !view.document?.scripts) return null;
  const entry = Array.from(view.document.scripts).findLast((script) =>
    script.type === "module" && /^app:\/\/-\/assets\/\d+\.[a-f0-9]+\.js$/.test(script.src));
  if (!entry) return null;
  try {
    const runtime = await load(entry.src);
    const modules = runtime?.__webpack_require__?.c;
    if (!modules || typeof modules !== "object") return null;
    const cached = evaUsageModuleIds.get(modules);
    if (cached !== undefined && Object.hasOwn(modules, cached)) {
      const server = evaCachedUsageServer(modules, cached);
      if (server) return server;
    }
    for (const id in modules) {
      if (id === cached || !Object.hasOwn(modules, id)) continue;
      const server = evaCachedUsageServer(modules, id);
      if (server) {
        evaUsageModuleIds.set(modules, id);
        return server;
      }
    }
    evaUsageModuleIds.delete(modules);
    return null;
  } catch {
    return null;
  }
}

function evaLocalThreadId(value) {
  return /^(?:local:)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value || "")
    ? value.toLowerCase().replace(/^local:/, "") : null;
}

function readEvaDesktopResult(view, signal, method, project, params) {
  const bridge = view.electronBridge;
  if (signal.aborted || !bridge) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const id = `eva-usage:${view.crypto.randomUUID()}`;
    const timeoutMs = 8000;
    let finished = false;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      view.removeEventListener("message", receive);
      signal.removeEventListener("abort", cancel);
      resolve(value);
    };
    const cancel = () => finish(null);
    const accept = (data) => {
      const { type, hostId, message } = data ?? {};
      if (type !== "mcp-response" || hostId !== "local" || message?.id !== id) return;
      const result = message.result;
      finish(!message.error && result && typeof result === "object" ? project(result) : null);
    };
    const receive = (event) => {
      if (event.source === view && event.origin === view.location.origin) accept(event.data);
    };
    const timeout = setTimeout(cancel, timeoutMs);
    view.addEventListener("message", receive);
    signal.addEventListener("abort", cancel, { once: true });
    async function send() {
      const service = await evaDesktopUsageService(view);
      if (finished) return;
      const request = params ? { id, method, params } : { id, method };
      if (!service) {
        await bridge.sendMessageFromView({ type: "mcp-request", hostId: "local", request });
        return;
      }
      // Desktop may deliver a response directly or post it to this same window.
      const reply = await service.request({
        hostId: "local",
        request: { ...request, params: params ?? (method === "account/rateLimits/read"
          ? { excludeResetCreditDetails: true } : {}) },
        source: method === "thread/read" ? "thread" : "account",
        priority: "background",
        timeoutMs,
        expiresAtMs: Date.now() + timeoutMs,
      });
      try {
        if (reply && !finished) accept(reply);
      } finally {
        reply?.[Symbol.dispose]?.();
      }
    }
    send().catch(cancel);
  });
}

async function readEvaAccountUsage(view, signal) {
  const [quotas, tokens] = await Promise.all([
    readEvaDesktopResult(view, signal, "account/rateLimits/read", usageQuotaWindows),
    readEvaDesktopResult(view, signal, "account/usage/read", usageTokenTotals),
  ]);
  return { quotas, tokens };
}

function readEvaThreadRollout(view, signal, threadId) {
  threadId = evaLocalThreadId(threadId);
  if (!threadId) return Promise.resolve(null);
  return readEvaDesktopResult(view, signal, "thread/read", (result) => {
    const thread = result.thread;
    return thread?.id === threadId && typeof thread.path === "string" ? thread.path : null;
  }, { threadId, includeTurns: false });
}

function createEvaAccountUsagePanel(t, getLocale, onLayout) {
  let usageRead = null;
  let usageSnapshot = null;
  const usagePanel = document.createElement("div");
  usagePanel.className = "eva-usage-panel";
  usagePanel.innerHTML = [
    '<div class="eva-usage-toolbar"><span class="eva-usage-status" role="status"></span>',
    '<button type="button" class="eva-config-action eva-usage-refresh"></button></div>',
    '<div class="eva-usage-quotas" hidden></div><p class="eva-usage-detail" data-eva-usage-empty="quota" hidden></p>',
    '<dl class="eva-usage-totals" hidden></dl><p class="eva-usage-detail" data-eva-usage-empty="tokens" hidden></p>',
  ].join("");
  const usageStatus = usagePanel.querySelector(".eva-usage-status");
  const usageRefresh = usagePanel.querySelector(".eva-usage-refresh");
  const usageQuotas = usagePanel.querySelector(".eva-usage-quotas");
  const usageTotals = usagePanel.querySelector(".eva-usage-totals");
  const noQuota = usagePanel.querySelector('[data-eva-usage-empty="quota"]');
  const noTokens = usagePanel.querySelector('[data-eva-usage-empty="tokens"]');
  usageRefresh.addEventListener("click", refreshUsage);

  function renderUsage() {
    const loading = usageRead !== null;
    const available = usageSnapshot && (usageSnapshot.quotas !== null || usageSnapshot.tokens !== null);
    const locale = getLocale();
    const number = new Intl.NumberFormat(locale);
    const resetTime = new Intl.DateTimeFormat(locale, {
      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const refreshTime = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    usageRefresh.setAttribute("aria-disabled", String(loading));
    usageRefresh.textContent = t("usageRefresh");
    usagePanel.setAttribute("aria-busy", String(loading));
    usageStatus.textContent = "";
    if (loading) usageStatus.textContent = t("usageLoading");
    else if (available) usageStatus.textContent = t("usageUpdated", { time: refreshTime.format(usageSnapshot.readAt) });
    else if (usageSnapshot) usageStatus.textContent = t("usageError");

    usageQuotas.replaceChildren();
    for (const quota of usageSnapshot?.quotas ?? []) {
      const label = !quota.minutes ? t("usageWindow")
        : quota.minutes % 1440 === 0 ? t("usageDays", { count: number.format(quota.minutes / 1440) })
        : quota.minutes % 60 === 0 ? t("usageHours", { count: number.format(quota.minutes / 60) })
        : t("usageMinutes", { count: number.format(quota.minutes) });
      const remaining = t("usageRemaining", { percent: number.format(quota.remaining) });
      const card = document.createElement("div");
      card.className = "eva-usage-quota";
      const heading = document.createElement("div");
      heading.className = "eva-usage-quota-label";
      const name = document.createElement("b");
      name.textContent = label;
      const value = document.createElement("span");
      value.textContent = remaining;
      heading.append(name, value);
      const meter = document.createElement("progress");
      meter.className = "eva-usage-meter";
      meter.max = 100;
      meter.value = quota.remaining;
      meter.setAttribute("aria-label", `${label} · ${remaining}`);
      card.append(heading, meter);
      if (quota.resetsAt !== null) {
        const reset = document.createElement("small");
        reset.className = "eva-usage-detail";
        reset.textContent = t("usageResetAt", { time: resetTime.format(quota.resetsAt * 1000) });
        card.appendChild(reset);
      }
      usageQuotas.appendChild(card);
    }
    usageQuotas.hidden = !usageQuotas.childElementCount;
    noQuota.hidden = !available || !usageQuotas.hidden;
    noQuota.textContent = t("usageNoQuota");

    usageTotals.replaceChildren();
    const tokens = usageSnapshot?.tokens;
    const counts = [
      [tokens?.latestDay ? t("usageLatestDay", { date: tokens.latestDay.date }) : "", tokens?.latestDay?.tokens],
      [t("usageTotal"), tokens?.lifetimeTokens],
    ];
    for (const [label, count] of counts) {
      if (count == null) continue;
      const row = document.createElement("div");
      const name = document.createElement("dt");
      name.textContent = label;
      const value = document.createElement("dd");
      value.textContent = number.format(count);
      row.append(name, value);
      usageTotals.appendChild(row);
    }
    usageTotals.hidden = !usageTotals.childElementCount;
    noTokens.hidden = !available || !usageTotals.hidden;
    noTokens.textContent = t("usageNoTokens");
    onLayout();
  }

  async function refreshUsage() {
    if (usageRead) return;
    const controller = new AbortController();
    usageRead = controller;
    renderUsage();
    const snapshot = await readEvaAccountUsage(window, controller.signal)
      .catch(() => ({ quotas: null, tokens: null }));
    if (usageRead !== controller) return;
    usageRead = null;
    usageSnapshot = { ...snapshot, readAt: Date.now() };
    renderUsage();
  }

  function cancelUsageRead() {
    usageRead?.abort();
    usageRead = null;
    usageSnapshot = null;
  }

  return { element: usagePanel, paint: renderUsage, refresh: refreshUsage, cancel: cancelUsageRead };
}

function contextUsage(snapshot) {
  const used = snapshot?.contextUsedTokens;
  const capacity = snapshot?.contextWindowTokens;
  if (!Number.isSafeInteger(used) || used < 0 || !Number.isSafeInteger(capacity) || capacity <= 0) {
    return null;
  }
  return { used, capacity, ratio: used / capacity };
}

function composerUsageView(gap, showSpeed = false) {
  if (gap < 28) return "hidden";
  if (showSpeed) {
    if (gap < 84) return "icon";
    if (gap < 128) return "speed";
    if (gap < 180) return "count";
    return gap < 304 ? "compact" : "full";
  }
  if (gap < 44) return "icon";
  if (gap < 84) return "count";
  return gap < 180 ? "compact" : "full";
}

function installEvaComposerUsage({ overlay, t, locale, onOpen, showOutputSpeed }) {
  const badge = document.createElement("button");
  badge.type = "button";
  badge.className = "eva-composer-usage";
  badge.hidden = true;
  badge.setAttribute("aria-haspopup", "dialog");
  badge.setAttribute("aria-expanded", "false");
  badge.setAttribute("aria-controls", "eva-codex-usage-details");
  const badgeTotals = document.createElement("span");
  badgeTotals.className = "eva-usage-badge-totals";
  const badgeSpeed = document.createElement("span");
  badgeSpeed.className = "eva-usage-badge-speed";
  badge.append(badgeTotals, badgeSpeed);

  const popover = document.createElement("section");
  popover.id = "eva-codex-usage-details";
  popover.className = "eva-usage-popover";
  popover.hidden = true;
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-labelledby", "eva-codex-usage-title");
  popover.innerHTML = [
    '<header class="eva-usage-popover-head"><b id="eva-codex-usage-title"></b>',
    '<button type="button" class="eva-usage-close">×</button></header>',
    '<div class="eva-usage-popover-grid">',
    '<section class="eva-usage-context" data-eva-context="unavailable">',
    '<h3></h3><b class="eva-context-percent"></b>',
    '<div class="eva-context-vessel" aria-hidden="true"><div class="eva-context-liquid"></div></div>',
    '<div class="eva-context-scale" aria-hidden="true"><span></span><span></span><span></span></div>',
    '<small class="eva-context-caption"><span></span><span hidden></span></small></section>',
    '<div class="eva-usage-popover-details">',
    '<section class="eva-usage-thread"><h3></h3><dl class="eva-usage-metrics"></dl>',
    '<div class="eva-usage-speed-series" hidden>',
    '<svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true"><polyline></polyline></svg>',
    '<span></span><span></span></div></section>',
    '<section class="eva-usage-account"><h3></h3></section>',
    '</div></div>',
  ].join("");
  const title = popover.querySelector("#eva-codex-usage-title");
  const closeButton = popover.querySelector(".eva-usage-close");
  const contextPanel = popover.querySelector(".eva-usage-context");
  const contextTitle = contextPanel.querySelector("h3");
  const contextPercent = contextPanel.querySelector(".eva-context-percent");
  const [contextCaption, contextRemaining] = contextPanel.querySelectorAll(".eva-context-caption span");
  const ticks = contextPanel.querySelectorAll(".eva-context-scale span");
  const threadTitle = popover.querySelector(".eva-usage-thread h3");
  const metrics = popover.querySelector(".eva-usage-metrics");
  const speedSeries = popover.querySelector(".eva-usage-speed-series");
  const speedChart = speedSeries.querySelector("polyline");
  const [speedPeak, speedAverage] = speedSeries.querySelectorAll("span");
  const accountTitle = popover.querySelector(".eva-usage-account h3");
  const account = createEvaAccountUsagePanel(t, locale, queuePaint);
  accountTitle.after(account.element);
  overlay.appendChild(popover);

  const markerSelector = "[data-above-composer-conversation-id]";
  const inactive = "[data-app-shell-active-page='false'], [aria-hidden='true'], [inert], [hidden]";
  let current = null;
  let snapshot = null;
  let rollout = null;
  let request = null;
  let retryAt = 0;
  let numberFormats = null;
  let renderedSnapshot = null;
  let renderedLocale = null;
  let paintFrame = 0;
  let observedControls = new Set();
  const resizeObserver = new ResizeObserver(queuePaint);

  const formatters = () => {
    const language = locale();
    if (numberFormats?.language !== language) {
      numberFormats = {
        language,
        number: new Intl.NumberFormat(language),
        compact: new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 }),
        rate: new Intl.NumberFormat(language, { maximumFractionDigits: 1 }),
        seconds: new Intl.NumberFormat(language, { maximumFractionDigits: 3 }),
        percent: new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 }),
      };
    }
    return numberFormats;
  };

  function cacheHit(percentage) {
    return snapshot.inputTokens > 0 && snapshot.cachedInputTokens != null
      ? percentage.format(Math.min(1, snapshot.cachedInputTokens / snapshot.inputTokens))
      : "—";
  }

  function renderPopover() {
    if (popover.hidden || !snapshot) return;
    const { language, number, compact, rate, percent, seconds } = formatters();
    if (renderedSnapshot === snapshot && renderedLocale === language) return;
    if (renderedLocale !== language) {
      popover.lang = language;
      title.textContent = t("usageDetails");
      closeButton.setAttribute("aria-label", t("usageClose"));
      contextTitle.textContent = t("usageContext");
      threadTitle.textContent = t("usageThread");
      accountTitle.textContent = t("usageSubscription");
      account.paint();
    }
    const context = contextUsage(snapshot);
    const fill = context ? Math.min(100, context.ratio * 100) : 0;
    contextPanel.dataset.evaContext = context ? "available" : "unavailable";
    contextPanel.style.setProperty("--eva-context-fill", `${fill}%`);
    contextPercent.textContent = context ? percent.format(context.ratio) : "—";
    contextCaption.textContent = context
      ? `${compact.format(context.used)} / ${compact.format(context.capacity)} Token`
      : t("usageContextMissing");
    contextCaption.title = context
      ? `${number.format(context.used)} / ${number.format(context.capacity)} Token`
      : "";
    contextRemaining.hidden = context === null;
    contextRemaining.textContent = context
      ? t("usageContextRemaining", { percent: percent.format(Math.max(0, 1 - context.ratio)) })
      : "";
    ticks.forEach((tick, index) => {
      tick.textContent = context ? compact.format(Math.round(context.capacity * (3 - index) / 4)) : "";
    });

    const speed = snapshot.outputSpeed;
    const counts = [
      ["usageTotal", number.format(snapshot.totalTokens)],
      ["usageThreadInput", snapshot.inputTokens == null ? null : number.format(snapshot.inputTokens)],
      ["usageThreadOutput", snapshot.outputTokens == null ? null : number.format(snapshot.outputTokens)],
      ["usageThreadCache", cacheHit(percent)],
      ["tpsAria", speed ? `${rate.format(speed.latest)} tok/s` : "—"],
    ];
    metrics.replaceChildren();
    for (const [label, value] of counts) {
      if (value === null) continue;
      const row = document.createElement("div");
      const name = document.createElement("dt");
      const data = document.createElement("dd");
      name.textContent = t(label);
      data.textContent = value;
      if (label === "tpsAria") {
        row.title = speed
          ? t("tpsTitle", { tokens: number.format(speed.tokens), seconds: seconds.format(speed.durationMs / 1000) })
          : t("tpsMissing");
      }
      row.append(name, data);
      metrics.appendChild(row);
    }
    speedSeries.hidden = !(speed?.rates.length > 1);
    if (!speedSeries.hidden) {
      const length = speed.rates.length - 1;
      const ceiling = Math.max(1, speed.peak);
      const points = speed.rates.map((sample, index) =>
        `${(100 * index / length).toFixed(1)},${(21 - 18 * sample / ceiling).toFixed(1)}`).join(" ");
      speedChart.setAttribute("points", points);
      speedPeak.textContent = t("tpsPeak", { value: rate.format(speed.peak) });
      speedAverage.textContent = t("tpsAverage", { value: rate.format(speed.average) });
    }
    renderedSnapshot = snapshot;
    renderedLocale = language;
  }

  function positionPopover() {
    if (popover.hidden) return;
    const anchor = badge.getBoundingClientRect();
    const viewport = overlay.getBoundingClientRect();
    const margin = 12;
    const gap = 8;
    if (anchor.width <= 0 || anchor.bottom <= viewport.top || anchor.top >= viewport.bottom ||
      anchor.right <= viewport.left || anchor.left >= viewport.right) {
      closePopover();
      return;
    }
    const above = anchor.top - viewport.top - gap;
    const below = viewport.bottom - anchor.bottom - gap;
    const anchorAbove = above >= below;
    const maxHeight = Math.max(0, (anchorAbove ? above : below) - margin);
    const width = popover.offsetWidth;
    const center = (anchor.left + anchor.right) / 2 - viewport.left;
    const left = Math.max(margin, Math.min(center - width / 2, viewport.width - width - margin));
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = anchorAbove ? "auto" : `${anchor.bottom - viewport.top + gap}px`;
    popover.style.bottom = anchorAbove ? `${viewport.bottom - anchor.top + gap}px` : "auto";
    popover.style.maxHeight = `${maxHeight}px`;
  }

  function outsidePopover(event) {
    if (!badge.contains(event.target) && !popover.contains(event.target)) closePopover();
  }

  function scrollPopover(event) {
    if (!(event.target instanceof Node) || !popover.contains(event.target)) queuePaint();
  }

  function escapePopover(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closePopover(true);
  }

  function closePopover(restoreFocus = false) {
    if (popover.hidden) return;
    popover.hidden = true;
    badge.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outsidePopover, true);
    document.removeEventListener("focusin", outsidePopover, true);
    window.removeEventListener("keydown", escapePopover, true);
    window.removeEventListener("scroll", scrollPopover, true);
    account.cancel();
    if (restoreFocus && badge.isConnected && !badge.hidden) {
      badge.focus({ preventScroll: true });
    }
  }

  function togglePopover(event) {
    event.stopPropagation();
    if (!popover.hidden) {
      closePopover(true);
      return;
    }
    if (!snapshot || badge.hidden || !badge.isConnected) return;
    onOpen();
    popover.hidden = false;
    badge.setAttribute("aria-expanded", "true");
    renderPopover();
    positionPopover();
    if (popover.hidden) return;
    document.addEventListener("pointerdown", outsidePopover, true);
    document.addEventListener("focusin", outsidePopover, true);
    window.addEventListener("keydown", escapePopover, true);
    window.addEventListener("scroll", scrollPopover, { capture: true, passive: true });
    closeButton.focus({ preventScroll: true });
    account.refresh();
  }
  badge.addEventListener("click", togglePopover);
  closeButton.addEventListener("click", () => closePopover(true));

  function findComposer() {
    for (const leading of document.querySelectorAll("main [data-composer-leading-controls]")) {
      const row = leading.parentElement;
      const trailing = row?.querySelector(":scope > [data-composer-trailing-controls]");
      const main = leading.closest("main");
      if (!trailing || !main || row.closest(inactive) ||
        row.clientWidth === 0 || getComputedStyle(row).visibility !== "visible") continue;
      const marker = [...main.querySelectorAll(markerSelector)].find((node) => !node.closest(inactive));
      const id = evaLocalThreadId(marker?.getAttribute("data-above-composer-conversation-id")?.trim());
      if (id) return { row, leading, trailing, id };
    }
    return null;
  }

  function composerControls(node) {
    return [...node.querySelectorAll("button, [role='button'], a[href], input")];
  }

  function visibleBounds(controls) {
    return controls.map((control) => control.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
  }

  function observeControls(next) {
    for (const element of observedControls) {
      if (!next.has(element)) resizeObserver.unobserve(element);
    }
    for (const element of next) {
      if (!observedControls.has(element)) resizeObserver.observe(element);
    }
    observedControls = next;
  }

  function queuePaint() {
    if (paintFrame) return;
    paintFrame = requestAnimationFrame(() => {
      paintFrame = 0;
      paint();
    });
  }

  function paint() {
    if (!current || !snapshot) {
      if (observedControls.size) {
        resizeObserver.disconnect();
        observedControls.clear();
      }
      badge.hidden = true;
      closePopover();
      return;
    }
    const bounds = current.row.getBoundingClientRect();
    const leading = composerControls(current.leading);
    const trailing = composerControls(current.trailing);
    observeControls(new Set([current.row, ...leading, ...trailing]));
    const start = Math.max(bounds.left, ...visibleBounds(leading).map((rect) => rect.right));
    const end = Math.min(bounds.right, ...visibleBounds(trailing).map((rect) => rect.left));
    const gap = Math.floor(end - start - 14);
    const showSpeed = showOutputSpeed();
    const view = composerUsageView(gap, showSpeed);
    badge.hidden = view === "hidden";
    if (badge.hidden) {
      closePopover();
      return;
    }
    const { number, compact, rate, percent } = formatters();
    const count = compact.format(snapshot.totalTokens);
    const hit = cacheHit(percent);
    const full = t("threadTokens", { value: number.format(snapshot.totalTokens) });
    const cache = t("threadCache", { value: hit });
    const text = {
      count,
      compact: `${count} · ${hit}`,
      full: `${t("threadTokens", { value: count })} · ${cache}`,
    }[view] ?? "";
    const speed = snapshot.outputSpeed;
    const speedText = speed ? `${rate.format(speed.latest)} tok/s` : "— tok/s";
    const label = showSpeed ? (speed ? `${t("tpsAria")} ${speedText}` : t("tpsMissing")) : "";
    badge.dataset.evaUsageView = view;
    badge.dataset.evaUsageSpeed = speed ? "measured" : "unavailable";
    badgeTotals.hidden = !text;
    badgeSpeed.hidden = !showSpeed || view === "icon";
    if (badgeTotals.textContent !== text) badgeTotals.textContent = text;
    if (badgeSpeed.textContent !== speedText) badgeSpeed.textContent = speedText;
    const detail = [full, cache, label].filter(Boolean).join(" · ");
    if (badge.getAttribute("aria-label") !== detail) badge.setAttribute("aria-label", detail);
    badge.title = `${t("usageDetails")}\n${detail}`;
    badge.style.left = `${(start + end) / 2 - bounds.left}px`;
    badge.style.maxWidth = `${gap}px`;
    renderPopover();
    positionPopover();
  }

  function refresh() {
    const next = findComposer();
    if (next?.id !== current?.id) {
      closePopover();
      request?.controller.abort();
      request = null;
      rollout = null;
      snapshot = null;
      retryAt = 0;
    }
    if (next?.row !== current?.row) {
      current?.row.removeAttribute("data-eva-composer-usage");
      badge.remove();
    }
    current = next;
    if (current && badge.parentElement !== current.row) {
      current.row.setAttribute("data-eva-composer-usage", "");
      current.row.appendChild(badge);
    }
    if (current && !rollout && !request && !document.hidden && Date.now() >= retryAt) {
      const controller = new AbortController();
      const pending = { controller, promise: null };
      const threadId = current.id;
      request = pending;
      pending.promise = readEvaThreadRollout(window, controller.signal, threadId)
        .catch(() => null)
        .then((file) => {
          if (request !== pending) return;
          rollout = file;
          request = null;
          retryAt = Date.now() + 15000;
        });
    }
    paint();
  }

  async function target(wait = false) {
    if (wait) {
      refresh();
      await request?.promise;
    }
    return current && rollout && !document.hidden
      ? { threadId: current.id, filePath: rollout, snapshot }
      : null;
  }

  function publish(threadId, value) {
    refresh();
    if (current?.id !== threadId) return;
    snapshot = value;
    paint();
  }

  function cleanup() {
    closePopover();
    popover.remove();
    cancelAnimationFrame(paintFrame);
    resizeObserver.disconnect();
    observedControls.clear();
    request?.controller.abort();
    request = null;
    current?.row.removeAttribute("data-eva-composer-usage");
    badge.remove();
    current = null;
    snapshot = null;
    rollout = null;
  }

  return { refresh, paint, target, publish, close: closePopover, cleanup };
}
