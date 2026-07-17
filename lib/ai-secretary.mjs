const ROUND_FIELD_LIMITS = Object.freeze({
  title: 16,
  line: 48,
  detail: 60,
  resolvedFlavor: 20,
  briefing: 80,
  reportComment: 100,
  secretaryNote: 80
});

const STRATEGIES = ["comfort", "push", "vision", "deflect"];
const ALLOWED_DURATIONS = new Set([30, 60, 90]);
const SAFE_ID = /^[A-Za-z0-9:_-]{1,64}$/;

const FORBIDDEN_MEDICAL =
  /医学建议|医疗建议|诊断|就医|医生|伤病|受伤|伤痛|疼痛|损伤|康复|后遗症|膝盖.{0,8}(疼|痛|伤|损)|腰.{0,8}(疼|痛|伤|损)|关节.{0,8}(疼|痛|伤|损)/i;
const FORBIDDEN_TRAINING =
  /真实训练|训练描述|训练建议|训练计划|训练周期|训练效率|训练效果|生物力学|运动链|力线|发力模式|发力|静态拉伸|拉伸流程|动作指导|坐姿|调整姿势|营养摄入|体脂率|HIIT|乳酸|蛋白质|热量|卡路里|增肌|减脂|建议.{0,12}(训练|锻炼|深蹲|卧推|硬拉|拉伸|热身)|应该.{0,12}(训练|锻炼|深蹲|卧推|硬拉|拉伸|热身)/i;
const FORBIDDEN_REAL_BODY =
  /真实身体|身体倾斜|失去支撑|支撑力|影响呼吸|呼吸困难|站立|行走|小腿.{0,8}(支撑|稳定)/i;
const NUMERICAL_TRAINING =
  /\d+(?:\.\d+)?\s*(?:kg|公斤|千克|斤|组|次|下)|(?:训练|锻炼|深蹲|卧推|硬拉|拉伸|热身).{0,12}\d+\s*(?:秒|分钟|小时)|\d+\s*(?:秒|分钟|小时).{0,12}(?:训练|锻炼|深蹲|卧推|硬拉|拉伸|热身)/i;

export function normalizeRoundContentContext(value) {
  if (!value || typeof value !== "object") return null;
  if (value.department !== "legs" || !ALLOWED_DURATIONS.has(value.duration)) return null;

  const incidentSlots = uniqueById(value.incidentSlots, normalizeIncidentSlot, 20);
  if (!incidentSlots.length) return null;

  const memoryFacts = uniqueById(value.memoryFacts, normalizeMemoryFact, 20);
  const strategyCounts = Object.fromEntries(
    STRATEGIES.map((strategy) => [strategy, normalizeCount(value.strategyCounts?.[strategy])])
  );
  const previousRound = normalizePreviousRound(value.previousRound);

  return {
    department: "legs",
    duration: value.duration,
    incidentSlots,
    memoryFacts,
    strategyCounts,
    ...(previousRound ? { previousRound } : {})
  };
}

export function buildRoundContentPrompt(context) {
  const normalized = normalizeRoundContentContext(context);
  if (!normalized) return null;

  return {
    system: [
      "你是《下一组再议 / Body Inc.》腿部事业群的 AI 部门秘书。",
      "只输出合法 json，不要输出 Markdown 或解释。",
      "使用简洁中文，风格是公司财报黑话与健身荒诞，但不能提供真实训练或医学建议。",
      "你只生成可见文案，不得输出或改变 severity、KPI、impact、risk、rating、timing、事故结果或任何数值规则。",
      "incidents 只能使用输入 incidentSlots 中的 id；memoryFactId 只能使用输入 memoryFacts 中的 id。",
      "nextRound.incidents 必须覆盖每个输入 incidentSlots 的 id，数量和顺序与 incidentSlots 一致，每个 id 恰好出现一次。",
      "每个 incidents 对象都必须包含非空的 id、title、line、detail、resolvedFlavor，不得只返回 briefing 或 reportComment。",
      "duration 是以秒计量的游戏计时器，只表示办公室小会倒计时；不得描述成真实训练时长、训练周期或运动周期。",
      "不得提及真实生物力学、运动链、力线、发力模式、发力、训练效率、训练计划、运动技术，也不得给出下一次训练建议。",
      "生成的 incidents 必须是绑定对应 base incident 的荒诞公司办公室事件，不得改写成身体机理、运动表现或训练分析。",
      "当 memoryFacts 非空时，必须输出恰好一个允许的 memoryFactId，并把其提供的 fact label 自然融入 briefing；不得声称 memoryFacts 为空。",
      "当 memoryFacts 为空时，必须省略 memoryFactId；不得虚构玩家历史。",
      "字段上限按 Unicode 字符计算：title 16、line 48、detail 60、resolvedFlavor 20、briefing 80、reportComment 100、secretaryNote 80。",
      "避免伤病、疼痛、诊断、康复、营养摄入、真实动作指导以及带组数、次数、重量的训练指令。",
      "json output example: {\"reportComment\":\"本局复盘\",\"nextRound\":{\"briefing\":\"下局开场\",\"memoryFactId\":\"fact_id\",\"incidents\":[{\"id\":\"incident_id\",\"title\":\"标题\",\"line\":\"现场文案\",\"detail\":\"说明\",\"resolvedFlavor\":\"处理反馈\"}]},\"secretaryNote\":\"AI Agent 已完成改稿\"}"
    ].join("\n"),
    user: JSON.stringify({
      task: "generate_round_content_as_json",
      constraints: ROUND_FIELD_LIMITS,
      outputRequirements: {
        incidentIds: normalized.incidentSlots.map((item) => item.id),
        requiredIncidentFields: ["id", "title", "line", "detail", "resolvedFlavor"],
        memory: {
          mode: normalized.memoryFacts.length ? "select_exactly_one" : "omit_memoryFactId",
          allowedIds: normalized.memoryFacts.map((item) => item.id)
        }
      },
      context: normalized
    })
  };
}

export function sanitizeRoundContentResponse(value, baseContext) {
  const context = normalizeRoundContentContext(baseContext);
  if (!context || !value || typeof value !== "object") return null;

  const allowedIncidentIds = new Set(context.incidentSlots.map((item) => item.id));
  const allowedMemoryIds = new Set(context.memoryFacts.map((item) => item.id));
  const incidents = [];
  const seenIncidentIds = new Set();

  for (const item of Array.isArray(value.nextRound?.incidents) ? value.nextRound.incidents : []) {
    if (!allowedIncidentIds.has(item?.id) || seenIncidentIds.has(item.id)) continue;

    const incident = { id: item.id };
    for (const field of ["title", "line", "detail", "resolvedFlavor"]) {
      const copy = sanitizeGeneratedCopy(item[field], ROUND_FIELD_LIMITS[field]);
      if (copy) incident[field] = copy;
    }

    if (Object.keys(incident).length > 1) {
      incidents.push(incident);
      seenIncidentIds.add(item.id);
    }
  }

  let briefing = sanitizeGeneratedCopy(value.nextRound?.briefing, ROUND_FIELD_LIMITS.briefing);
  if (!briefing && !incidents.length) return null;

  const memoryFact =
    context.memoryFacts.find((fact) => fact.id === value.nextRound?.memoryFactId) ||
    context.memoryFacts[0] ||
    null;
  if (memoryFact) {
    const memoryLabel = memoryFact.label.replace(/[。！？!?]+$/u, "");
    if (!briefing.includes(memoryLabel)) {
      briefing = truncate(`记得：${memoryLabel}。${briefing}`, ROUND_FIELD_LIMITS.briefing);
    }
  }
  const memoryFactId = memoryFact && allowedMemoryIds.has(memoryFact.id) ? memoryFact.id : "";
  const reportComment = sanitizeGeneratedCopy(
    value.reportComment,
    ROUND_FIELD_LIMITS.reportComment
  );
  const secretaryNote =
    sanitizeGeneratedCopy(value.secretaryNote, ROUND_FIELD_LIMITS.secretaryNote) ||
    "AI Agent 已完成本轮改稿。";

  return {
    ...(reportComment ? { reportComment } : {}),
    nextRound: {
      briefing,
      ...(memoryFactId ? { memoryFactId } : {}),
      incidents
    },
    secretaryNote
  };
}

export function parseJsonContent(content, { allowWrapped = false } = {}) {
  if (!content || typeof content !== "string") return null;
  try {
    return JSON.parse(content);
  } catch {
    if (!allowWrapped) return null;
    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) return null;
    try {
      return JSON.parse(content.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export function buildDeepSeekRequestBody(model, prompt) {
  return {
    model,
    thinking: { type: "disabled" },
    messages: [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user }
    ],
    temperature: 0.9,
    max_tokens: 1400,
    response_format: { type: "json_object" },
    stream: false
  };
}

function uniqueById(values, normalize, maxItems) {
  const result = [];
  const seen = new Set();
  for (const value of Array.isArray(values) ? values.slice(0, maxItems) : []) {
    const item = normalize(value);
    if (!item || seen.has(item.id)) continue;
    result.push(item);
    seen.add(item.id);
  }
  return result;
}

function normalizeIncidentSlot(value) {
  if (!value || !SAFE_ID.test(value.id || "")) return null;
  return {
    id: value.id,
    owner: sanitizePromptText(value.owner, 32),
    baseTitle: sanitizePromptText(value.baseTitle, 32),
    baseLine: sanitizePromptText(value.baseLine, 80),
    baseDetail: sanitizePromptText(value.baseDetail, 120)
  };
}

function normalizeMemoryFact(value) {
  if (!value || !SAFE_ID.test(value.id || "")) return null;
  const label = sanitizeGeneratedCopy(value.label, 80);
  if (!label) return null;
  return { id: value.id, label };
}

function normalizePreviousRound(value) {
  if (!value || typeof value !== "object") return null;

  const history = (Array.isArray(value.history) ? value.history : []).slice(-8).map((item) => ({
    handling: sanitizePromptText(item?.handling, 24),
    target: sanitizePromptText(item?.target, 64),
    eventTitle: sanitizePromptText(item?.eventTitle, 48)
  }));
  const risks = (Array.isArray(value.risks) ? value.risks : [])
    .slice(-8)
    .map((item) => sanitizePromptText(item, 32))
    .filter(Boolean);
  const culture = sanitizePromptText(value.culture, 32);

  return {
    reportId: sanitizePromptText(value.reportId, 64),
    rating: sanitizePromptText(value.rating, 20),
    timingLabel: sanitizePromptText(value.timingLabel, 32),
    culture,
    risks,
    history
  };
}

function normalizeCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count) || count < 0) return 0;
  return Math.min(9999, Math.floor(count));
}

function sanitizePromptText(value, max) {
  if (typeof value !== "string") return "";
  return truncate(cleanText(value), max);
}

function sanitizeGeneratedCopy(value, max) {
  if (typeof value !== "string") return "";
  const cleaned = cleanText(value);
  if (!cleaned || hasForbiddenCopy(cleaned)) return "";
  return truncate(cleaned, max);
}

function cleanText(value) {
  return value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
}

function truncate(value, max) {
  return Array.from(value).slice(0, max).join("");
}

function hasForbiddenCopy(value) {
  return (
    FORBIDDEN_MEDICAL.test(value) ||
    FORBIDDEN_TRAINING.test(value) ||
    FORBIDDEN_REAL_BODY.test(value) ||
    NUMERICAL_TRAINING.test(value)
  );
}
