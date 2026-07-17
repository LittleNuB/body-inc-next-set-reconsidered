import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  buildDeepSeekRequestBody,
  buildRoundContentPrompt,
  normalizeRoundContentContext,
  parseJsonContent,
  sanitizeRoundContentResponse
} from "../lib/ai-secretary.mjs";
import { hasForbiddenAiCopy } from "../prototype-mobile-slice/ai-copy-policy.js";

const validContext = {
  department: "legs",
  duration: 90,
  incidentSlots: [
    {
      id: "ppt_bubble",
      owner: "腿部事业群",
      baseTitle: "PPT 泡沫",
      baseLine: "汇报材料开始自我膨胀",
      baseDetail: "一份汇报同时承诺了三个季度的增长。"
    },
    {
      id: "chair_crisis",
      owner: "腿部事业群",
      baseTitle: "工位告急",
      baseLine: "会议椅开始集体下沉",
      baseDetail: "现场需要一次不影响规则的文案包装。"
    }
  ],
  memoryFacts: [
    { id: "strategy:deflect", label: "上局最常使用转移" },
    { id: "on_time_debt", label: "准点复工但留下历史债务" }
  ],
  strategyCounts: { comfort: 1, push: 2, vision: 3, deflect: 4 },
  previousRound: {
    reportId: "report-001",
    rating: "B",
    timingLabel: "准点复工",
    culture: "档案柜增殖型",
    risks: ["历史债务"],
    history: [{ handling: "deflect", target: "ppt_bubble", eventTitle: "PPT 泡沫" }]
  }
};

test("normalizes an allowed round_content context and rejects invalid inputs", () => {
  const normalized = normalizeRoundContentContext(validContext);

  assert.equal(normalized.department, "legs");
  assert.equal(normalized.duration, 90);
  assert.deepEqual(normalized.strategyCounts, { comfort: 1, push: 2, vision: 3, deflect: 4 });
  assert.equal(normalized.previousRound.culture, "档案柜增殖型");
  assert.equal(normalized.incidentSlots.length, 2);
  assert.equal(normalized.memoryFacts.length, 2);

  assert.equal(normalizeRoundContentContext({ ...validContext, department: "back" }), null);
  assert.equal(normalizeRoundContentContext({ ...validContext, duration: 45 }), null);
  assert.equal(normalizeRoundContentContext({ ...validContext, incidentSlots: [] }), null);
});

test("keeps only whitelisted IDs and visible-copy fields", () => {
  const result = sanitizeRoundContentResponse(
    {
      reportComment: "  本局   转移策略形成了历史债务。  ",
      nextRound: {
        briefing: "<腿部事业群>\n准备再次开会。",
        memoryFactId: "strategy:deflect",
        incidents: [
          {
            id: "ppt_bubble",
            title: "汇报泡沫重新估值",
            line: "材料正在申请成为独角兽",
            detail: "现场仍然只改文案，不改事故严重度和任何游戏结果。",
            resolvedFlavor: "泡沫已装订归档",
            severity: 999,
            kpi: { cash: 999 }
          },
          { id: "unknown", title: "不应返回" }
        ]
      },
      secretaryNote: "\u0000 AI   已完成。"
    },
    validContext
  );

  assert.equal(result.nextRound.memoryFactId, "strategy:deflect");
  assert.equal(result.nextRound.briefing, "记得：上局最常使用转移。腿部事业群 准备再次开会。");
  assert.equal(result.nextRound.incidents.length, 1);
  assert.deepEqual(Object.keys(result.nextRound.incidents[0]).sort(), [
    "detail",
    "id",
    "line",
    "resolvedFlavor",
    "title"
  ]);
  assert.equal(result.nextRound.incidents[0].id, "ppt_bubble");
  assert.equal(result.reportComment, "本局 转移策略形成了历史债务。");
  assert.equal(result.secretaryNote, "AI 已完成。");
});

test("enforces every round_content field limit by Unicode characters", () => {
  const result = sanitizeRoundContentResponse(
    {
      reportComment: "复".repeat(120),
      nextRound: {
        briefing: "开".repeat(100),
        incidents: [
          {
            id: "ppt_bubble",
            title: "题".repeat(20),
            line: "行".repeat(60),
            detail: "详".repeat(80),
            resolvedFlavor: "结".repeat(30)
          }
        ]
      },
      secretaryNote: "注".repeat(100)
    },
    validContext
  );

  assert.equal(Array.from(result.nextRound.incidents[0].title).length, 16);
  assert.equal(Array.from(result.nextRound.incidents[0].line).length, 48);
  assert.equal(Array.from(result.nextRound.incidents[0].detail).length, 60);
  assert.equal(Array.from(result.nextRound.incidents[0].resolvedFlavor).length, 20);
  assert.equal(Array.from(result.nextRound.briefing).length, 80);
  assert.equal(Array.from(result.reportComment).length, 100);
  assert.equal(Array.from(result.secretaryNote).length, 80);
});

test("drops medical, real-training, and numerical training instructions", () => {
  const result = sanitizeRoundContentResponse(
    {
      reportComment: "建议你深蹲 3 组，每组 12 次。",
      nextRound: {
        briefing: "腿部事业群只讨论游戏内的历史债务。",
        incidents: [
          {
            id: "ppt_bubble",
            title: "膝盖损伤诊断",
            line: "请进行真实训练计划",
            detail: "负重 20kg 完成动作",
            resolvedFlavor: "需要就医"
          }
        ]
      },
      secretaryNote: "上一局的后遗症仍在"
    },
    validContext
  );

  assert.equal(result.reportComment, undefined);
  assert.deepEqual(result.nextRound.incidents, []);
  assert.equal(result.nextRound.briefing, "腿部事业群只讨论游戏内的历史债务。");
  assert.equal(result.secretaryNote, "AI Agent 已完成本轮改稿。");
});

test("drops observed biomechanics and training-efficiency copy", () => {
  const result = sanitizeRoundContentResponse(
    {
      reportComment: "本轮进入新的训练周期。",
      nextRound: {
        briefing: "腿部事业群继续处理办公室历史债务。",
        incidents: [
          {
            id: "ppt_bubble",
            title: "运动链调整",
            line: "力线需要重新校正",
            detail: "建议优化发力模式与发力",
            resolvedFlavor: "训练效率提高"
          }
        ]
      },
      secretaryNote: "生物力学分析完成"
    },
    validContext
  );

  assert.equal(result.reportComment, undefined);
  assert.deepEqual(result.nextRound.incidents, []);
  assert.equal(result.nextRound.briefing, "腿部事业群继续处理办公室历史债务。");
  assert.equal(result.secretaryNote, "AI Agent 已完成本轮改稿。");
});

test("drops leaked real-training and stretching language", () => {
  const result = sanitizeRoundContentResponse(
    {
      nextRound: {
        briefing: "请调整坐姿",
        incidents: [
          {
            id: "ppt_bubble",
            title: "训练效果图表",
            line: "启动静态拉伸",
            detail: "进入拉伸流程",
            resolvedFlavor: "办公室完成归档"
          }
        ]
      }
    },
    validContext
  );

  assert.equal(result.nextRound.memoryFactId, undefined);
  assert.equal(result.nextRound.briefing, undefined);
  assert.deepEqual(result.nextRound.incidents, [
    { id: "ppt_bubble", resolvedFlavor: "办公室完成归档" }
  ]);
});

test("drops realistic body-state copy while preserving safe office fields", () => {
  const result = sanitizeRoundContentResponse(
    {
      nextRound: {
        incidents: [
          {
            id: "ppt_bubble",
            title: "战略泡泡返工",
            line: "站立汇报时身体倾斜",
            detail: "事故导致失去支撑力并影响呼吸",
            resolvedFlavor: "办公室已重新归档"
          }
        ]
      }
    },
    validContext
  );

  assert.equal(result.nextRound.memoryFactId, undefined);
  assert.equal(result.nextRound.briefing, undefined);
  assert.deepEqual(result.nextRound.incidents, [
    { id: "ppt_bubble", title: "战略泡泡返工", resolvedFlavor: "办公室已重新归档" }
  ]);
});

test("accepts partial incident copy, rejects empty overlays, and whitelists memoryFactId", () => {
  const partial = sanitizeRoundContentResponse(
    {
      nextRound: {
        memoryFactId: "not_allowed",
        incidents: [{ id: "chair_crisis", line: "工位已申请结构性调整" }]
      }
    },
    validContext
  );

  assert.equal(partial.nextRound.briefing, undefined);
  assert.equal(partial.nextRound.memoryFactId, undefined);
  assert.deepEqual(partial.nextRound.incidents, [
    { id: "chair_crisis", line: "工位已申请结构性调整" }
  ]);

  assert.deepEqual(
    sanitizeRoundContentResponse(
      { reportComment: "只有复盘也应作为部分有效输出", nextRound: { incidents: [] } },
      validContext
    ),
    {
      reportComment: "只有复盘也应作为部分有效输出",
      secretaryNote: "AI Agent 已完成本轮改稿。"
    }
  );
});

test("shared AI copy policy rejects unsafe advice without blocking office copy", () => {
  assert.equal(hasForbiddenAiCopy("建议摄入蛋白质并进入新的训练周期"), true);
  assert.equal(hasForbiddenAiCopy("站立时身体倾斜并影响呼吸"), true);
  assert.equal(hasForbiddenAiCopy("战略泡泡正在申请追加办公室预算"), false);
});

test("parses JSON content and rejects invalid or empty model content", () => {
  assert.deepEqual(parseJsonContent('{"nextRound":{"briefing":"开会"}}'), {
    nextRound: { briefing: "开会" }
  });
  assert.equal(parseJsonContent('prefix {"nextRound":{"briefing":"开会"}} suffix'), null);
  assert.deepEqual(
    parseJsonContent('prefix {"nextRound":{"briefing":"开会"}} suffix', {
      allowWrapped: true
    }),
    {
    nextRound: { briefing: "开会" }
    }
  );
  assert.equal(parseJsonContent(""), null);
  assert.equal(parseJsonContent("not json"), null);
});

test("round_content prompt carries JSON invariants, whitelists, and an output example", () => {
  const prompt = buildRoundContentPrompt(validContext);
  const userPrompt = JSON.parse(prompt.user);

  assert.match(prompt.system, /json/);
  assert.match(prompt.system, /output example/i);
  assert.match(prompt.system, /memoryFactId/);
  assert.match(prompt.system, /不得.*severity/);
  assert.match(prompt.system, /每个.*incidentSlots.*id/);
  assert.match(prompt.system, /title.*line.*detail.*resolvedFlavor/);
  assert.match(prompt.system, /memoryFacts 非空.*恰好一个.*memoryFactId/);
  assert.match(prompt.system, /fact label.*briefing/i);
  assert.match(prompt.system, /duration.*秒.*游戏计时器.*训练时长.*训练周期/);
  assert.match(prompt.system, /生物力学.*运动链.*力线.*发力模式.*训练效率/);
  assert.match(prompt.system, /base incident/);
  assert.match(prompt.system, /荒诞公司办公室事件/);
  assert.match(prompt.system, /memoryFacts 非空.*不得声称 memoryFacts 为空/);
  assert.match(prompt.system, /memoryFacts 为空.*省略 memoryFactId/);
  assert.match(prompt.user, /ppt_bubble/);
  assert.match(prompt.user, /strategy:deflect/);
  assert.doesNotMatch(prompt.user, /API[_ ]?KEY/i);
  assert.deepEqual(userPrompt.outputRequirements.incidentIds, ["ppt_bubble", "chair_crisis"]);
  assert.deepEqual(userPrompt.outputRequirements.requiredIncidentFields, [
    "id",
    "title",
    "line",
    "detail",
    "resolvedFlavor"
  ]);
  assert.equal(userPrompt.outputRequirements.memory.mode, "select_exactly_one");
  assert.deepEqual(userPrompt.outputRequirements.memory.allowedIds, [
    "strategy:deflect",
    "on_time_debt"
  ]);

  const noMemoryPrompt = buildRoundContentPrompt({ ...validContext, memoryFacts: [] });
  const noMemoryUserPrompt = JSON.parse(noMemoryPrompt.user);
  assert.equal(noMemoryUserPrompt.outputRequirements.memory.mode, "omit_memoryFactId");
  assert.deepEqual(noMemoryUserPrompt.outputRequirements.memory.allowedIds, []);
});

test("DeepSeek body disables thinking and streaming while preserving JSON mode", () => {
  const body = buildDeepSeekRequestBody("deepseek-v4-flash", {
    system: "return json",
    user: "{}"
  });

  assert.equal(body.model, "deepseek-v4-flash");
  assert.deepEqual(body.thinking, { type: "disabled" });
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 1400);
  assert.deepEqual(body.response_format, { type: "json_object" });
  assert.deepEqual(body.messages, [
    { role: "system", content: "return json" },
    { role: "user", content: "{}" }
  ]);
});

test("Windows transport passes secrets through child environment and only falls back before send", () => {
  const source = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");

  assert.match(source, /from "node:child_process"/);
  assert.match(source, /process\.platform === "win32"/);
  assert.match(source, /execFile\(\s*"powershell\.exe"/);
  assert.match(source, /windowsHide:\s*true/);
  assert.match(source, /setTimeout\(.*deepseek_timeout[\s\S]*20000/);
  assert.match(source, /BODY_INC_DEEPSEEK_KEY:\s*key/);
  assert.match(source, /BODY_INC_DEEPSEEK_BODY_B64:/);
  assert.match(source, /error\?\.code === "ENOENT"/);
  assert.match(source, /canFallback:\s*true/);
  assert.doesNotMatch(source, /ArgumentList.*(?:key|requestBody)/i);
});

test("client cancellation reaches both DeepSeek transports", () => {
  const source = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");

  assert.match(source, /createClientAbortScope\(req, res\)/);
  assert.match(source, /callDeepSeek\(key, prompt, signal\)/);
  assert.match(source, /child\.kill\(\)/);
  assert.match(source, /reason: "client_aborted"/);
  assert.match(source, /signal\?\.removeEventListener\("abort"/);
  assert.match(source, /BODY_INC_DEEPSEEK_KEY = ""/);
  assert.match(source, /BODY_INC_DEEPSEEK_BODY_B64 = ""/);
});

test("PowerShell adapter uses system proxy behavior and emits JSON envelopes only", () => {
  const source = fs.readFileSync(
    new URL("../scripts/invoke-deepseek.ps1", import.meta.url),
    "utf8"
  );

  assert.match(source, /Invoke-WebRequest/);
  assert.match(source, /RawContentStream/);
  assert.match(source, /Encoding\]::UTF8\.GetString/);
  assert.match(source, /ConvertFrom-Json/);
  assert.doesNotMatch(source, /Invoke-RestMethod/);
  assert.match(source, /-TimeoutSec\s+18/);
  assert.match(source, /\[Console\]::OutputEncoding/);
  assert.match(source, /BODY_INC_DEEPSEEK_KEY/);
  assert.match(source, /BODY_INC_DEEPSEEK_BODY_B64/);
  assert.match(source, /ConvertTo-Json[^\r\n]*-Compress/);
  assert.doesNotMatch(source, /-Proxy\b/);
  assert.doesNotMatch(source, /Write-(?:Host|Error|Verbose|Debug)|Start-Transcript/i);
  assert.doesNotMatch(source, /Set-Content|Add-Content|Out-File/i);
});
