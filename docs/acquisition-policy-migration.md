# Acquisition policy retirement and runtime migration inventory

> Audit baseline: `feature/v1.1-monitoring-first` at `161fe92952cfe896b380c91ea1862d8398fc574c`.
> Inventory only; this document does not define a replacement acquisition policy.

## Human-owned handoff

The former Agent-authored Gate C/source-qualification workflow is retired. Root [ACQUISITION_POLICY.md](../ACQUISITION_POLICY.md) intentionally contains only:

```text
STATUS: PENDING HUMAN AUTHORSHIP
AUTHOR: Project Owner & Network Engineer
```

Real-source collection remains disabled until the project owner and network engineer author the policy. Agents must not infer, extend or create parallel approval requirements. Privacy, access-denial handling, data authenticity and private/public isolation remain technical safeguards.

## Retired policy locations

## 原始政策行号索引

以下行号对应本次审计的基线 `161fe92952cfe896b380c91ea1862d8398fc574c`，便于追溯；它们不是新生效条款。

- `AGENTS.md:18,35,38,40`：Gate C 职责/状态及重复采集审批语句。
- 九个 `.codex/agents/*.toml:6`：重复的供应商访问授权条件；`data_engineering_lead.toml:8` 还有 Gate C 职责名称；`data_validation.toml:2,8` 的“来源许可”职责描述已改为来源信息验证。
- `docs/v1.1-gate-c-qualification.md:19-34`：旧来源资格、书面许可、请求次数/时间窗、URL/到期配置及生产发布审批流程。
- `docs/v1-railway-staging.md:76-85`：每目标书面证据与资格步骤。
- `docs/v1.1-release-gates.md:63`：独立 per-target Gate C approval。
- `docs/v1.1-autonomous-progress.md:15,25-28`：已完成 E2-B 之前的旧验收计划及书面许可待办。
- `docs/v1.1-monitoring-launch.md:25,47`：旧 Gate C 端点/频率/预算流程和独立授权表述。
- `docs/v1-cloud-pilot.md:59-64`：逐目标批准与资格步骤。
- `docs/cloud-architecture.md:25,111`：轮询许可指令及作为当前 blocker 的来源许可审查。
- `docs/v1-beta-readiness.md:20`：Gate C 字样仅用于 Beta 不采集测试边界，改为现状描述。
- `docs/email-outbox.md:17`：代码资格清单说明已改为遗留 fail-closed 技术保护。
- 未合并历史分支：`feature/hierarchical-agent-collaboration` 保留早期 Gate C 指引；`sprint/unified-closed-beta` 的 `docs/v1.1-gate-c-qualification.md:19-70` 含后续 Agent 编写的 risk-based/source-bar 条款。本分支未导入这些活动规则；分支本身未被修改。

| Location | Retired instructions removed from active use | Treatment |
|---|---|---|
| `AGENTS.md` | Gate C as a qualification duty; source-access/republication approvals as repeated project rules | Single human policy pointer; technical refusal, privacy, truth and isolation retained |
| `.codex/agents/*.toml` (9 files) | Repeated provider access “unless separately authorized” clause | Replaced by the single policy pointer and no Agent-created approval layer; unrelated role boundaries retained |
| `docs/v1.1-gate-c-qualification.md` | Source-specific written request, exact URL/cadence windows, per-run review, read/republication permission and production checklist | Full historical text archived with retirement banner at `docs/archive/2026-11-29-v1.1-gate-c-qualification.md`; former path is a retired pointer |
| `docs/v1-railway-staging.md`, section C | Per-target written evidence, request limits, qualification criteria | Replaced with retirement notice; resource/deployment sections A/B remain |
| `docs/v1.1-release-gates.md` | Separate per-target Gate C approval | Replaced with retirement notice |
| `docs/v1.1-autonomous-progress.md` | Request for written read/republication permission and planned bounded pilot | Converted to historical research notes; completed E2-B record retained |
| `docs/v1.1-monitoring-launch.md` | Gate C-defined target, cadence, budget and separate approval workflow | Replaced with policy placeholder reference; refusal handling retained |
| `docs/v1-cloud-pilot.md` | Enable one approved target at a time and qualify using prescribed live evidence | Replaced with empty-target interim status; infrastructure/technical boundaries retained |
| `docs/cloud-architecture.md` | “Confirm permitted polling” and source permission as an active deployment blocker | Reframed as historical evidence/runtime configuration; no access decision is inferred |
| `docs/v1-beta-readiness.md` | Gate C phrasing inside Beta test scope | Reworded: Beta verification does not poll; Beta scope remains |

The product-specific application automation statement in `docs/v1-application-assistant.md` remains because it concerns automated rental applications, not acquisition. Source attribution, factual verification, privacy and no-bypass safeguards remain. The only project Skill now references the human policy without adding steps. `.codex/config.toml` contains agent scheduling only. The current branch tree has one root `AGENTS.md`; no nested instruction file, `railway.toml`, or `SPRINT_STATUS.md` was found. No other project Skills exist in this branch.

## Runtime and environment controls found

This inventories current code behavior; it is not a new policy. Do not remove a safety control merely because its current name contains “approval.”

| Code or setting | Current effect | Current handling |
|---|---|---|
| `cloud/config.js` `MONITOR_TARGETS` default | Previously selected all adapters when omitted | Changed here to empty by default; explicit IDs still select targets |
| `.env.example` `MONITOR_TARGETS` | Previously listed all five monitors | Changed here to empty safe default |
| `cloud/worker.js`, `cloud/scheduled.js` default override | Missing target env becomes empty | Keep fail-closed |
| `MONITOR_RUN_MODE` | `idle`, `zero-target-test`, `private-pilot`, `production`; validates compatible collection/publication configuration | Keep current disabled behavior; mode semantics need human-policy mapping later |
| `LIVE_MONITORING_APPROVED` | Active targets require literal `true`; zero-target rejects live enablement | Keep fail-closed while human policy is pending |
| `MONITOR_APPROVED_URLS` | Exact HTTPS URL allowlist | Retain as egress scope; do not broaden/remove now |
| `MONITOR_APPROVAL_EXPIRES_AT` | Requires future expiry for active scheduled runs; contributes deadline | Keep current fail-closed behavior pending future mapping |
| `MONITOR_REQUEST_LIMIT`, `MONITOR_JOB_TIMEOUT_SECONDS`, `MONITOR_SCHEDULED_AT` | Bound request count, runtime and late scheduler starts | Technical controls; keep |
| Per-target `*_INTERVAL_SECONDS`, `*_TRANSPORT` | Configure cadence and transport | Inert with empty targets; not authorization |
| `PILOT_DATABASE_URL`, `DATABASE_URL` | Isolates pilot DB from ordinary DB configuration | Keep database isolation |
| `CF_ACCOUNT_ID`, `CF_KV_NAMESPACE_ID`, `CF_KV_WRITE_TOKEN` | Configure public snapshot writer | Credentials are not authorization; keep mode and data-scope guards |
| `PUBLICATION_APPROVED_UNTIL` | Production publication expiry guard | Keep fail-closed publication scope checks |
| `QUALIFIED_CLOUD_TARGETS` in `cloud/v0.js` | Empty code constant prevents current production qualification | Keep empty; technical stop only, not permission evidence |

### Runtime protections to preserve

- `cloud/scheduled.js`: validates configuration before DB/collector/publisher construction, separates pilot DB from KV, request/time bounds, deadline, target scope, no scheduled browser acquisition, lock/resource cleanup.
- `cloud/transport.js`: exact configured URL scope, request budget, timeouts/cancellation, redirect control, 401/403/429 refusal classification, no retry or bypass, parser failures remain errors.
- `cloud/snapshot-publisher.js`: complete write configuration, known mode, pristine OFFLINE/null/empty zero-target check, production expiry/scope, 1 MiB cap, redirect rejection and timeout.
- `cloud/v0.js`: empty qualification list and conservative stale/error/unknown semantics.
- `cloud/worker.js`: safe empty-target default and graceful shutdown.

Current production-mode fields are migration items only after the human policy exists. This audit does not invent replacements or weaken fail-closed behavior.

## Tests and workflows

- `tests/scheduled-edge.test.mjs`: preserve no-snapshot 503, pristine zero-target, pilot DB/publication isolation, URL scope, 401/403/429, partial-parse, expiry and publication-scope regressions. The mode/approval/source qualification test is intentionally retained until runtime mapping after human policy authorship.
- `tests/cloud.test.mjs`: updated to assert omitted target env enables zero monitors.
- `.github/workflows/ci.yml`: regression/build only; no live provider requests, deployment, secrets or real notification sends; unchanged.
- E2-A/E2-B scripts explicitly set empty targets and live monitoring false; unchanged.

## Branch and historical-policy drift

The historical `feature/hierarchical-agent-collaboration` contains the earlier Gate C workflow. `sprint/unified-closed-beta` adds an Agent-authored “risk-based source qualification” and “minimum source bar” policy; it is not adopted as human policy and should be treated as retired if those refs are later integrated. This task performed no source collection, cloud deployment, secret change or production-data operation.
