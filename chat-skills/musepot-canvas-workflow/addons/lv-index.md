# Standalone Chat Add-on · LV7–LV20 Slim Index & Strict (Default) / Light Draft Tiers

> **Modular Add-on (`addons/`) · Tag Index `#lv-index` `#lv-strict` `#lv-light`**
> Progressive stage-focused routing layer over the untouched Core Workbench specs (`references/common-rules.md`, `references/long-take-spec.md`, `references/director-spec.md`). **Default is always Strict (`#lv-strict`)** so MusePot's core anti-failure moat (`LV7`–`LV11`, `LV12`–`LV17`) is never weakened by LLM shortcutting. Slim indexing defers only genuinely conditional branches (`LV20` auto-duration, `LV18`–`LV19` repair, and Read-Only Blind Audit). Removable independently without breaking Core.

---

## 1. Execution Tiers (`#lv-strict` Default vs. `#lv-light` Explicit Draft)

| Tier | Tag | Selection Rule | Loaded Up Front | Conditional Stage Loading |
|---|---|---|---|---|
| **Strict *(Default)*** | `#lv-strict` | **Always active by default** for every normal production run, final delivery, blind audit, or `Auto Review & Repair: On`. | This Slim Index + **ALL core anti-failure gates** of the active mode (`AI Director`: `LV7`–`LV11`; `One-Take`: `LV12`–`LV17`). | Loads conditional branches only when actually entered: `LV20` (only `durationMode = auto` planning), `LV18`–`LV19` (only when `Auto Review & Repair: On` + confirmed fixable seam defect), and Blind Audit protocol (only on read-only audit of an existing video). |
| **Light *(Explicit Draft Only)*** | `#lv-light` | **Never auto-selected.** Activate **only** when the user explicitly asks for a quick draft / low-overhead test pass (e.g., *"run a quick draft first"*). | Active mode baseline gates only (`AI Director`: `LV7`, `LV9`, `LV10`; `One-Take`: `LV12`–`LV15`; plus `LV20` if `auto`). | Mandatory escalation if a glaring defect triggers (`LV8`, `LV11`, `LV16`–`LV17`). **Every deliverable MUST be labeled `DRAFT (Light tier)`** — never marked as final accepted delivery, and untriggered gates are logged `Not run (Light draft)` instead of `Pass`. |

### Non-Negotiable Moat-Protection Rules

1. **Strict is the default — never downgrade silently.** The agent must never switch to `#lv-light` on its own to save tokens or skip distant/occluded/zonal checks.
2. **Slim indexing = stage focus, not weaker audits.** During normal production, all core detection gates (`LV7`–`LV11` or `LV12`–`LV17`) remain 100% active; only conditional branches (`LV18`–`LV19` repair, `LV20` auto-duration, blind-audit protocol) wait until their exact stage fires.
3. **Never mix modes.** Loading this index never authorizes loading both `long-take-spec.md` and `director-spec.md` into the same task.

---

## 2. LV7–LV20 Slim Routing Index (`#lv-index`)

Read **only** the rows matching your active mode (`director` or `long-take`, plus `LV20` when `durationMode = auto`).

### AI Director Mode (`references/director-spec.md`)

| Gate | Tag | Load Policy (Default Strict) | One-Line Check | Conditional Trigger | Exact Core Section |
|---|---|---|---|---|---|
| **LV7** | `#lv7` | **Always-On (Strict + Light)** | Per-shot character identity, wardrobe & prop lock against fixed baseline (never promote drifted frames). | Always active whenever a character appears. | `references/director-spec.md` → `### LV7 · Per-Shot Character Comparison` |
| **LV8** | `#lv8` | **Always-On (Strict)** *(Light: escalate)* | Re-audit every long-shot, occluded, background, or re-entering appearance independently at native pixels. | Always active in Strict; in Light draft, escalate if character exits/re-enters or shifts close↔wide. | `references/director-spec.md` → `### LV8 · Long Shots & Re-Entry` |
| **LV9** | `#lv9` | **Always-On (Strict + Light)** | Increment revision and re-verify **both** adjacent cuts & action continuity after any trim, re-edit, or retake. | Always active at every cut and after any revision. | `references/director-spec.md` → `### LV9 · Post-Rework Seam Re-Verification` |
| **LV10** | `#lv10` | **Always-On (Strict + Light)** | Verify must-see story events in chronological order: precondition → trigger → outcome (no reversed causality). | Always active against frozen `requiredEvents`. | `references/director-spec.md` → `### LV10 · Action Causality` |
| **LV11** | `#lv11` | **Always-On (Strict)** *(Light: escalate)* | Track every plot-critical object's full visible intervals (entry, path, contact, exit) across occlusions & cuts. | Always active in Strict; in Light draft, escalate if a key prop moves, drops, or passes occlusion. | `references/director-spec.md` → `### LV11 · Key-Object Trajectory` |

### One-Take Mode (`references/long-take-spec.md`)

| Gate | Tag | Load Policy (Default Strict) | One-Line Check | Conditional Trigger | Exact Core Section |
|---|---|---|---|---|---|
| **LV12** | `#lv12` | **Always-On (Strict + Light)** | Pre-dispatch candidate seam & net-frame ledger (`[in, out)`, hard/net deficit, signed offset, longest contiguous run). | Always active before every dispatch and after every clip/trim. | `references/long-take-spec.md` → `### LV12 · Pre-Dispatch Candidate Seam & Net-Frame Audit` |
| **LV13** | `#lv13` | **Always-On (Strict + Light)** | Log verbatim prompt, UTF-8 byte length/SHA-256, exact ordered `@Ref` attachments, and verified tool receipts. | Always active before every dispatch. | `references/long-take-spec.md` → `### LV13 · Submitted Text & Image Audit` |
| **LV14** | `#lv14` | **Always-On (Strict + Light)** | Full-file frame scan (cross-clip + intra-clip cuts), 1× real-time playback around every seam, and no-masking rule. | Always active at rough cut and final delivery. *(Load Blind Review protocol only on Read-Only Audit.)* | `references/long-take-spec.md` → `## LV14 · Full-File Delivery Acceptance` |
| **LV15** | `#lv15` | **Always-On (Strict + Light)** | Independent A/V source-interval & sync-offset audit; sync dialogue/foley must follow every picture trim. | Always active whenever audio exists or is required. | `references/long-take-spec.md` → `## LV15 · Independent Audio/Video Sync Audit` |
| **LV16** | `#lv16` | **Always-On (Strict)** *(Light: escalate)* | Verify distant/occluded details at native pixels (visible facts vs. inference vs. unknown); prevent segment-by-segment drift. | Always active in Strict; in Light draft, escalate on occluded hand/prop contact or multi-clip wardrobe drift. | `references/long-take-spec.md` → `## LV16 · Verify Long-Shot Details Before Revising` |
| **LV17** | `#lv17` | **Always-On (Strict)** *(Light: escalate)* | Zonal motion, luma, chroma, texture & sharpness measurement across seams (background, feet, face, hands, props separately). | Always active in Strict; in Light draft, escalate on any visible seam jump, flash, or color shift. | `references/long-take-spec.md` → `## LV17 · Zonal Motion & Color/Light Measurement` |
| **LV18** | `#lv18` | **Conditional (Repair Stage)** | Non-generative seam repair (paired trim → sub-pixel warp → luma/chroma match → static texture → authorized ambient gain) + post-encode re-check. | Load **only** when `Auto Review & Repair` is **On** AND `LV14`–`LV17` confirm a fixable seam defect. | `references/long-take-spec.md` → `## LV18 · Active Non-Generative Repair & Re-Verification` |
| **LV19** | `#lv19` | **Conditional (Repair Stage)** | Frozen master + immutable export history, max 3 non-generative repair rounds, rollback on regression, documented stop reason. | Load **only** when `Auto Review & Repair` is **On** AND repair is attempted (or during final repair sign-off). | `references/long-take-spec.md` → `## LV19 · Track Defects Through Final Re-Verification` |

### Shared Conditional Gate (Both Modes)

| Gate | Tag | Load Policy | One-Line Check | Conditional Trigger | Exact Core Section |
|---|---|---|---|---|---|
| **LV20** | `#lv20` | **Conditional (Auto-Duration Plan Only)** | Zero-generation beat-based duration planning (`10s < seconds ≤ 30s`), trim/overlap loss, budget estimate; never prefill `25s`. | Load **only** when `durationMode = auto` and target duration is not yet frozen (`operation = plan`). | `SKILL.md` → `Stage 4 · Common Rule 3` (Workbench: `skills/auto-duration.md`) |

---

## 3. On-Demand Loading Protocol for Sidebar Agent & Chat Muse

When querying by tag (via `docs/agent-skill-index.json` or `GET /api/ai/index`):
1. Start with `#lv-index` + **`#lv-strict` (default)** and the active mode (`#long-take` or `#director`).
2. Keep all core anti-failure gates active (`LV7`–`LV11` or `LV12`–`LV17`).
3. Defer **only** conditional branches (`#lv20` auto-duration planning, `#lv18`–`#lv19` non-generative repair, and read-only blind audit) until their condition is actually entered.
4. Switch to `#lv-light` **only** on explicit user request for a quick draft, and visibly stamp the output `DRAFT (Light tier)`.
