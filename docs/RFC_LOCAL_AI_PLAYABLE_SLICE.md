# RFC: Local AI Playable Slice

Status: Implemented and locally accepted

Date: 2026-07-17

## Outcome

Deliver a local mobile H5 game at `http://127.0.0.1:8765/` that:

- Has a complete, repeatable 30/60/90-second game loop.
- Uses real DeepSeek output during normal play.
- Generates fresh visible incident copy without delegating rules to AI.
- Lets the Leg Business Group remember and react to game facts across rounds.
- Remains playable with a clearly labeled local fallback.

The 90-second Leg Business Group round is the full acceptance path. Engine migration, WeChat packaging, a second department, and free chat are deferred.

## Ownership Boundary

Local rules own all gameplay facts:

- Timer and overtime.
- KPI values and deltas.
- Incident identity, severity, escalation, resolution, and side effects.
- Risk stickers, ratings, report facts, and deterministic memory tags.

AI may output only:

- Round briefing.
- Incident title, scene line, detail, and resolved flavor for an allowed local incident id.
- Department report comment.
- A reference to an allowed local memory fact id.

The frontend overlays AI copy through a display metadata helper. It must never mutate `incidentCatalog` or read AI data when calculating mechanics.

## Round Content Contract

The existing `POST /api/ai-secretary` accepts `kind: "round_content"` with:

```json
{
  "kind": "round_content",
  "context": {
    "department": "legs",
    "duration": 90,
    "incidentSlots": [
      {
        "id": "legs_slumped",
        "owner": "腿部事业群",
        "baseTitle": "腿部趴桌",
        "baseLine": "楼梯业务申请破产。",
        "baseDetail": "它还愿意练，只是不想立刻站起来。"
      }
    ],
    "memoryFacts": [{ "id": "strategy:deflect", "label": "上局最常用转移" }],
    "strategyCounts": { "comfort": 0, "push": 0, "vision": 0, "deflect": 1 },
    "previousRound": {
      "reportId": "round-id",
      "rating": "准点带债",
      "timingLabel": "准点复工",
      "culture": "档案柜增殖型",
      "risks": ["历史遗留 +1"],
      "history": [{ "handling": "deflect", "target": "ppt_bubble", "eventTitle": "已转移" }]
    }
  }
}
```

Successful output:

```json
{
  "ok": true,
  "source": "ai",
  "reportComment": "腿部事业群的本局复盘。",
  "nextRound": {
    "briefing": "腿部事业群的下局开场。",
    "memoryFactId": "strategy:deflect",
    "incidents": [
      {
        "id": "legs_slumped",
        "title": "楼梯业务停牌",
        "line": "楼梯项目宣布盘中停牌。",
        "detail": "工位还在，复工意愿正在走审批。",
        "resolvedFlavor": "停牌暂时解除"
      }
    ]
  },
  "secretaryNote": "AI Agent 已准备下一局。"
}
```

Unknown ids and invalid fields are discarded. Partial valid output overlays local copy; missing fields remain local. The service returns `{ "ok": false, "source": "fallback", "reason": "..." }` when no usable output remains.

## Request Lifecycle And Persistence

- Home prepares the first round in the background.
- Start never waits. A ready pack is promoted and locked to that round; otherwise local copy is used.
- Settlement renders and saves the deterministic report first, then requests the department debrief and next round pack.
- Request tokens and report ids prevent late responses from changing an active round or the wrong report.
- Retry is available on home and report fallback states.
- The local archive remains backward compatible and stores bounded strategy counts, recent deterministic memory facts, AI source, report comment, and the prepared next pack.
- Only the most recent five reports contribute memory facts. No weight, pain, injury, technique, or real safety information is stored or sent.

## Acceptance Gates

The slice is complete only when all of the following pass:

1. `npm run check` and Node contract tests pass.
2. The 390x844 deterministic path reaches report, archive, and replay without console errors.
3. Comfort, push/vision, and deflect paths produce different local outcomes.
4. Mocked AI success, delay, malformed output, fallback, retry, and stale-request paths pass.
5. A real DeepSeek two-round smoke shows AI copy on at least two incidents, an AI report comment, and a next-round reference to an allowed previous-round fact.
6. The API key does not appear in frontend code, browser responses, logs, screenshots, or committed files.
7. Home, game, event sheet, report, and Archive Wall pass visual inspection at 390x844.

## Acceptance Result

Accepted locally on 2026-07-17:

- All 15 Node contract, transport-cancellation, and safety tests pass; static checks and diff checks pass.
- A controlled 390x844 Playwright flow passes 48 assertions, including two-round AI behavior, partial success, reload recovery, Archive Wall, three strategy signatures, no horizontal overflow, and no console or page errors.
- Comfort, push, and deflect produce three distinct deterministic KPI signatures; deflect also produces a different report title in the acceptance scenario.
- A real DeepSeek request using all six production incident slots returns six valid id-bound overlays and the requested whitelisted memory id.
- A real browser two-round smoke shows an AI report debrief and a remembered local strategy fact in the next briefing.
- AI failure, retry, stale response isolation, local report-first rendering, archive persistence, and key isolation are verified.
- Superseded browser requests cancel the active server transport; AI display titles do not enter deterministic report history.

The remaining gate is product judgment rather than implementation: a human playtest must decide whether the department personality creates enough replay desire.
