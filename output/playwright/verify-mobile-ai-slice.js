async (page) => {
  const log = [];
  const storageKey = "body-inc-mobile-slice-v2";
  const screenshotPaths = {
    home: "C:/Users/LittleNub/Documents/游戏黑客松/output/playwright/mobile-ai-home.png",
    event: "C:/Users/LittleNub/Documents/游戏黑客松/output/playwright/mobile-ai-event-sheet.png",
    report: "C:/Users/LittleNub/Documents/游戏黑客松/output/playwright/mobile-ai-slice-smoke.png",
    archive: "C:/Users/LittleNub/Documents/游戏黑客松/output/playwright/mobile-ai-archive.png"
  };
  const consoleErrors = [];
  const pageErrors = [];

  const expect = (condition, message) => {
    if (!condition) throw new Error(message);
    log.push(`ok - ${message}`);
  };
  const text = async (selector) => (await page.locator(selector).innerText()).replace(/\s+/g, " ").trim();
  const deferred = () => {
    let resolve;
    const promise = new Promise((done) => {
      resolve = done;
    });
    return { promise, resolve };
  };
  const waitForSignal = async (signal, label, timeoutMs = 1500) => {
    let timeout;
    try {
      await Promise.race([
        signal,
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), timeoutMs);
        })
      ]);
    } finally {
      clearTimeout(timeout);
    }
  };
  const readArchive = () =>
    page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "null"), storageKey);
  const jsonResponse = (payload) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(payload)
  });

  const staleRequestSeen = deferred();
  const releaseStaleResponse = deferred();
  const firstReportRequestSeen = deferred();
  const releaseFirstReportResponse = deferred();
  const secondNextOnlyResponseSeen = deferred();
  let routeMode = "bootstrap";
  let firstReportRequest = null;
  let secondReportNextOnlyRequest = null;
  let secondReportCommentOnlyRequest = null;
  let reportRequestCount = 0;

  const firstRoundPack = {
    ok: true,
    source: "ai",
    nextRound: {
      briefing: "AI 腿部值班稿：九十秒内先处理最大事故。",
      memoryFactId: "",
      incidents: [
        {
          id: "ppt_bubble",
          title: "战略泡泡堵门",
          line: "AI 发现战略泡泡正在占领复工通道。",
          detail: "这是受控生成的事故详情，规则严重度仍由本地决定。",
          resolvedFlavor: "泡泡已归档"
        },
        {
          id: "legs_slumped",
          title: "腿部集体趴桌",
          line: "腿部事业群正在申请延长恢复预算。",
          detail: "先处理最急事故，再决定是否追加安抚。",
          resolvedFlavor: "腿部重新坐直"
        }
      ]
    }
  };

  const staleSixtySecondPack = {
    ok: true,
    source: "ai",
    nextRound: {
      briefing: "过期六十秒稿不应进入活动回合。",
      memoryFactId: "",
      incidents: [
        {
          id: "ppt_bubble",
          title: "过期稿标题",
          line: "这段内容必须被隔离。",
          detail: "过期响应不得替换回合锁定文案。",
          resolvedFlavor: "过期稿"
        }
      ]
    }
  };

  const onConsole = (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  };
  const onPageError = (error) => pageErrors.push(error.message || String(error));
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  await page.route("**/api/ai-secretary", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") {
      await route.continue();
      return;
    }

    let body;
    try {
      body = request.postDataJSON();
    } catch {
      await route.fulfill({ status: 400, body: "invalid test request" });
      return;
    }

    if (body?.kind !== "round_content") {
      await route.fulfill({ status: 400, body: "unexpected test kind" });
      return;
    }

    const context = body.context || {};
    const isReportRequest = Boolean(context.previousRound?.reportId);

    if (routeMode === "bootstrap") {
      await route.fulfill(jsonResponse({ ok: false, source: "local" }));
      return;
    }
    if (routeMode === "fallback") {
      await route.fulfill(jsonResponse({ ok: false, source: "local" }));
      return;
    }

    if (!isReportRequest && context.duration === 60) {
      staleRequestSeen.resolve();
      await releaseStaleResponse.promise;
      try {
        await route.fulfill(jsonResponse(staleSixtySecondPack));
      } catch {
        // The browser may already have aborted the superseded request.
      }
      return;
    }

    if (!isReportRequest && context.duration === 90) {
      await route.fulfill(jsonResponse(firstRoundPack));
      return;
    }

    reportRequestCount += 1;
    const memoryFactId = Array.isArray(context.memoryFacts) ? context.memoryFacts[0]?.id || "" : "";

    if (reportRequestCount === 1) {
      firstReportRequest = body;
      firstReportRequestSeen.resolve();
      await releaseFirstReportResponse.promise;
      await route.fulfill(
        jsonResponse({
          ok: true,
          source: "ai",
          reportComment: "AI 复盘：你把战略泡泡转进档案柜，部门已经记住这次选择。",
          nextRound: {
            briefing: "AI 记得上一局的转移策略，这局先盯腿部趴桌。",
            memoryFactId,
            incidents: [
              {
                id: "legs_slumped",
                title: "记忆中的腿部趴桌",
                line: "部门带着上一局记忆回到会议桌。",
                detail: "第二局事故包已从财报响应晋升。",
                resolvedFlavor: "记忆事故已收住"
              },
              {
                id: "oxygen_red",
                title: "供氧账本追责",
                line: "供氧财务部要求解释上一局支出。",
                detail: "本地规则继续决定账本严重度。",
                resolvedFlavor: "账本暂时回正"
              }
            ]
          }
        })
      );
      return;
    }

    if (reportRequestCount === 2) {
      await route.fulfill(jsonResponse({ ok: false, source: "local" }));
      return;
    }

    if (reportRequestCount === 3) {
      secondReportNextOnlyRequest = body;
      secondNextOnlyResponseSeen.resolve();
      await route.fulfill(
        jsonResponse({
          ok: true,
          source: "ai",
          nextRound: {
            briefing: "AI 已先备好下一轮值班稿。",
            memoryFactId,
            incidents: [
              {
                id: "ppt_bubble",
                title: "重试后的战略泡泡",
                line: "复盘补签前，战略部先提交下轮议题。",
                detail: "部分成功不影响本地规则。",
                resolvedFlavor: "重试稿已处理"
              }
            ]
          }
        })
      );
      return;
    }

    secondReportCommentOnlyRequest = body;
    await route.fulfill(
      jsonResponse({
        ok: true,
        source: "ai",
        reportComment: "AI 重试成功：本地财报没有丢，部门复盘已补签。"
      })
    );
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:8765/", { waitUntil: "domcontentloaded" });
  await page.locator(".hero").waitFor({ state: "visible" });

  await page.evaluate((key) => {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        reports: [
          {
            reportId: "reload-pending",
            date: "2026-07-17",
            title: "待补签财报",
            rating: "准点带债",
            timingLabel: "准点复工",
            duration: 90,
            meetingSeconds: 90,
            risks: [],
            history: [],
            reportComment: "本地复盘仍可读取。",
            agentSource: "preparing",
            remainingSeverity: 1
          }
        ]
      })
    );
  }, storageKey);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-action="archive"]').click();
  await page.locator(".archive-card").waitFor({ state: "visible" });
  expect((await text(".agent-memory .agent-status")) === "本地预案", "reload converts an interrupted preparing report to local fallback");
  await page.locator('[data-action="home"]').click();

  const preservedEntries = await page.evaluate((key) => {
    const entries = {};
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const entryKey = window.localStorage.key(index);
      if (entryKey && entryKey !== key) entries[entryKey] = window.localStorage.getItem(entryKey);
    }
    window.localStorage.removeItem(key);
    return entries;
  }, storageKey);

  routeMode = "test";
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".hero").waitFor({ state: "visible" });
  const remainingEntries = await page.evaluate((key) => {
    const entries = {};
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const entryKey = window.localStorage.key(index);
      if (entryKey && entryKey !== key) entries[entryKey] = window.localStorage.getItem(entryKey);
    }
    return entries;
  }, storageKey);
  expect(JSON.stringify(remainingEntries) === JSON.stringify(preservedEntries), "reload clears only the app localStorage key");
  const layoutWidth = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth
  }));
  expect(layoutWidth.scrollWidth === layoutWidth.clientWidth, "390px layout does not overflow horizontally");

  await page.locator(".agent-card .agent-status", { hasText: "AI Agent" }).waitFor({ state: "visible" });
  expect((await text(".agent-card")).includes(firstRoundPack.nextRound.briefing), "90-second AI briefing is prepared on the home screen");
  await page.screenshot({ path: screenshotPaths.home, fullPage: true });

  await page.locator('[data-action="duration"][data-duration="60"]').click();
  await waitForSignal(staleRequestSeen.promise, "the delayed 60-second request");
  await page.locator('[data-action="duration"][data-duration="90"]').click();
  await page.locator(".agent-card .agent-status", { hasText: "AI Agent" }).waitFor({ state: "visible" });

  await page.locator('[data-action="start"]').click();
  await page.locator(".game").waitFor({ state: "visible" });
  expect((await text(".speech .micro")) === "AI Agent", "first round identifies AI Agent as its copy source");
  expect((await text(".speech")).includes(firstRoundPack.nextRound.briefing), "first round shows the generated AI briefing");
  expect((await text(".incident-ppt_bubble")).includes("战略泡泡堵门"), "first round promotes an allowed generated incident title");

  releaseStaleResponse.resolve();
  await page.waitForTimeout(120);
  expect(!(await text(".game")).includes("过期六十秒稿"), "a stale response does not replace the active round briefing");
  expect(!(await text(".incident-ppt_bubble")).includes("过期稿标题"), "a stale response does not replace locked incident copy");

  const needlesBefore = await page.locator(".device:not(.hidden) .needle").evaluateAll((nodes) => nodes.map((node) => node.style.left));
  await page.locator(".incident-ppt_bubble").click();
  await page.locator(".incident-modal").waitFor({ state: "visible" });
  expect((await text(".incident-modal")).includes("战略泡泡堵门"), "generated incident title is visible in the interaction modal");
  expect(
    (await text(".incident-modal")).includes("这是受控生成的事故详情"),
    "generated incident detail is visible in the interaction modal"
  );
  await page.screenshot({ path: screenshotPaths.event, fullPage: true });
  expect(await page.locator('.modal-action[data-handling="deflect"]').count() === 1, "normal deterministic handling choices remain available");
  await page.locator('.modal-action[data-handling="deflect"]').click();
  await page.locator(".incident-modal").waitFor({ state: "detached" });
  const needlesAfter = await page.locator(".device:not(.hidden) .needle").evaluateAll((nodes) => nodes.map((node) => node.style.left));
  expect(JSON.stringify(needlesAfter) !== JSON.stringify(needlesBefore), "handling changes deterministic KPI state");
  expect((await text(".speech")).includes("转移") || (await text(".speech")).includes("已转移"), "handling produces deterministic feedback");

  await page.locator('[data-action="settle"]').click();
  await page.locator(".report-card").waitFor({ state: "visible" });
  await waitForSignal(firstReportRequestSeen.promise, "the first report AI request");
  expect((await text(".report-card")).includes("今日肉身财报"), "local report appears immediately without waiting for AI");
  expect(!(await text(".report-card")).includes("战略泡泡堵门"), "generated incident title does not become a deterministic report fact");
  expect((await text(".agent-review .agent-status")) === "准备中", "report clearly shows AI work as asynchronous");
  expect(!(await text(".agent-review")).includes("AI 复盘："), "local report is independently readable before the AI response");

  const archiveBeforeAi = await readArchive();
  const firstReportId = archiveBeforeAi?.reports?.[0]?.reportId;
  expect(typeof firstReportId === "string" && firstReportId.startsWith("report-"), "settlement persists a stable reportId before AI returns");

  releaseFirstReportResponse.resolve();
  await page.locator(".agent-review", { hasText: "AI 复盘：你把战略泡泡转进档案柜" }).waitFor({ state: "visible" });
  expect((await text(".agent-review .agent-status")) === "AI Agent", "first report upgrades to AI Agent after the controlled response");
  expect(Boolean(firstReportRequest?.context?.memoryFacts?.[0]?.id), "first report request sends at least one valid local memory fact");
  expect(
    !firstReportRequest?.context?.previousRound?.history?.some((item) => String(item.eventTitle || "").includes("战略泡泡堵门")),
    "AI incident titles stay out of persisted deterministic history"
  );

  const archiveAfterAi = await readArchive();
  const firstStoredReport = archiveAfterAi.reports[0];
  expect(firstStoredReport.reportId === firstReportId, "AI enrichment preserves the reportId");
  expect(firstStoredReport.agentSource === "ai", "persisted report records AI as its source");
  expect(firstStoredReport.reportComment.includes("AI 复盘："), "persisted report stores the AI report comment");
  expect(archiveAfterAi.strategyCounts.deflect === 1, "persisted strategyCounts record deterministic handling");
  expect(Array.isArray(archiveAfterAi.memoryFacts) && archiveAfterAi.memoryFacts.length > 0 && archiveAfterAi.memoryFacts.length <= 4, "memoryFacts persist within the four-item bound");

  await page.locator('.report-actions [data-action="start"]').click();
  await page.locator(".game").waitFor({ state: "visible" });
  expect((await text(".speech")).includes("AI 记得上一局的转移策略"), "second round promotes the next AI briefing");
  expect((await text(".incident-legs_slumped")).includes("记忆中的腿部趴桌"), "second round promotes the next generated incident pack");
  const archiveDuringSecondRound = await readArchive();
  expect(archiveDuringSecondRound.reports[0].reportId === firstReportId, "reportId remains stable after the next round starts");

  await page.locator('[data-action="settle"]').click();
  await page.locator(".agent-retry").waitFor({ state: "visible" });
  expect((await text(".agent-review .agent-status")) === "本地预案", "isolated AI failure falls back without hiding the local report");
  expect((await text(".report-card")).includes("今日肉身财报"), "fallback keeps the second local report playable");
  await page.locator('.agent-retry[data-action="retry-ai"]').click();
  await waitForSignal(secondNextOnlyResponseSeen.promise, "the partial next-round retry response");
  await page.waitForTimeout(60);
  await page.locator('.agent-retry[data-action="retry-ai"]').waitFor({ state: "visible" });
  expect((await text(".agent-review .agent-status")) === "本地预案", "next-round-only success keeps the missing report comment on local fallback");
  expect(Boolean(secondReportNextOnlyRequest?.context?.memoryFacts?.[0]?.id), "partial next-round success binds to a valid requested memoryFactId");
  const archiveAfterNextOnly = await readArchive();
  expect(archiveAfterNextOnly.preparedRoundPack?.briefing === "AI 已先备好下一轮值班稿。", "next-round-only success persists its usable generated pack");

  await page.locator('.agent-retry[data-action="retry-ai"]').click();
  await page.locator(".agent-review", { hasText: "AI 重试成功" }).waitFor({ state: "visible" });
  expect((await text(".agent-review .agent-status")) === "AI Agent", "report-comment-only retry upgrades the fallback report to AI Agent");
  expect(Boolean(secondReportCommentOnlyRequest?.context?.memoryFacts?.[0]?.id), "report-comment-only retry still sends valid local memory facts");

  const finalArchive = await readArchive();
  expect(finalArchive.reports[0].agentSource === "ai", "retry result persists the AI source");
  expect(finalArchive.reports[0].reportComment.includes("AI 重试成功"), "retry result persists the AI report comment");
  expect(finalArchive.preparedRoundPack?.briefing === "AI 已先备好下一轮值班稿。", "report-only retry preserves the previously prepared next-round pack");
  expect(finalArchive.reports[1].reportId === firstReportId, "the original report keeps its stable id after a second settlement");
  await page.screenshot({ path: screenshotPaths.report, fullPage: true });

  await page.locator('.report-actions [data-action="archive"]').click();
  await page.locator(".archive-card").waitFor({ state: "visible" });
  expect((await text(".archive-card")).includes("档案墙"), "Archive Wall opens from the AI-enriched report");
  expect((await text(".agent-memory")).includes("最近几局更常用转移"), "Archive Wall shows bounded deterministic Agent memory");
  await page.screenshot({ path: screenshotPaths.archive, fullPage: true });

  routeMode = "fallback";
  const strategyResults = [];
  for (const strategy of ["comfort", "push", "deflect"]) {
    await page.goto("http://127.0.0.1:8765/", { waitUntil: "domcontentloaded" });
    await page.evaluate((key) => window.localStorage.removeItem(key), storageKey);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".hero").waitFor({ state: "visible" });
    await page.locator('[data-action="start"]').click();
    await page.locator(".incident-legs_slumped").click();
    await page.locator(`.modal-action[data-handling="${strategy}"]`).click();
    await page.locator(".incident-modal").waitFor({ state: "detached" });
    const needles = await page.locator(".device:not(.hidden) .needle").evaluateAll((nodes) => nodes.map((node) => node.style.left));
    const feedback = await text(".speech");
    await page.locator('[data-action="settle"]').click();
    await page.locator(".report-card").waitFor({ state: "visible" });
    strategyResults.push({ strategy, needles, feedback, reportTitle: await text(".report-card h1") });
  }
  expect(strategyResults.every((result) => result.feedback.length > 0), "comfort, push, and deflect each produce visible local feedback");
  expect(new Set(strategyResults.map((result) => JSON.stringify(result.needles))).size === 3, "comfort, push, and deflect produce three deterministic KPI signatures");
  expect(new Set(strategyResults.map((result) => result.reportTitle)).size >= 2, "strategy paths produce differentiated deterministic reports");

  expect(consoleErrors.length === 0, `page emits no console errors${consoleErrors.length ? `: ${consoleErrors.join(" | ")}` : ""}`);
  expect(pageErrors.length === 0, `page emits no uncaught errors${pageErrors.length ? `: ${pageErrors.join(" | ")}` : ""}`);

  page.off("console", onConsole);
  page.off("pageerror", onPageError);
  return log.join("\n");
}
