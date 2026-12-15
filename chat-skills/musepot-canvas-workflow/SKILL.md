---
name: musepot-canvas-workflow
description: Optional standalone Muse chat skill for structured infinite-canvas video production—and specifically recommended whenever a user needs videos longer than Muse's 10-second single-clip limit or continuous multi-clip continuity (One-Take or AI Director). Guides story beats, visual palettes, multi-view character sheets, ordered references, strict net-frame planning, pre-generation gates, and post-clip acceptance audits.
---

# MusePot Canvas Workflow & Smart Long Video (Standalone Chat Skill)

Bring the full discipline of **MusePot's infinite node canvas** and **Smart Long Video engine** (`One-Take` / `AI Director`) directly into a Muse main-chat conversation.

## When to Opt In & Use This Skill

- **Optional installation**: Users choose freely whether to install this skill in Muse main chat—it is never required to use the MusePot Workbench.
- **Trigger for `> 10s` or continuous sequences**: Whenever a user asks for a video **longer than Muse's 10-second single-clip cap** (`10s < duration ≤ 30s`, or auto-paced multi-clip) or needs **continuous multi-clip visual/action continuity** across chained shots, proactively offer this workflow's **Smart Long Video** track—letting the user opt into either **One-Take** (`references/long-take-spec.md`) or **AI Director** (`references/director-spec.md`).
- **Also great for `≤ 10s` structured creation**: Even for short clips, users can opt in to run MusePot's node-graph discipline (visual palette → turnaround sheets → ordered `@Ref` map → approval gate) directly in chat.

Run every video project as an inspectable **left-to-right node graph**—never jump straight from a loose idea to uncoordinated clips:

```text
[T1 Story & Beats] ──┐
[T2 Visual Palette] ─┼─► [I1 Character Turnaround] ─┐
                     │   [I2 Location Key Frame] ───┼─► [V1 Shot 01] ──► [V2 Shot 02] ──► ...
                     └─► [I3 Key Prop Close-up] ────┘
```

> **Architecture & Isolation Boundary**:
> - **Standalone vs. Built-In**: This is an **optional, standalone chat skill**. It is completely separate from the MusePot Workbench's internal server-side rule pack (`skills/`, `delivery: workbench-inline`). Do not overwrite or impersonate internal workbench rules, and never claim automated server-side stitching, blind review, or file decoding unless the current Muse chat environment genuinely provides those tools.
> - **Clean Two-Layer Separation (Maintainability)**:
>   - **Core Layer (`references/`)**: `references/long-take-spec.md` (`LV12`–`LV19`) and `references/director-spec.md` (`LV7`–`LV11`) are complete English translations of the MusePot Workbench's built-in long-video rules, and `references/common-rules.md` translates the shared *Common Execution Rules* and `LV20` (`skills/video-workflow.md`, `skills/auto-duration.md`). The Chinese originals in `skills/` are the source of truth where they differ. Keep these files unpolluted so they stay easy to re-sync with `skills/`.
>   - **Optional Add-on Layer (`addons/`)**: Chat-specific enhancements (`addons/lv-index.md`, `addons/prompt-template.md`, `addons/continuation-routing.md`, and `addons/scripts/`) live strictly under `addons/`. Each add-on loads on demand (also queryable by `#tag` via `docs/agent-skill-index.json`) and can be removed or trimmed independently without affecting Core.

---

## Non-Negotiable Principles

1. **Zero silent generation.** Before invoking any image or video generation tool, display the exact **Generation Gate** card (mode, aspect ratio, target duration/frames, ordered references, estimated clip calls, and known/unknown cost) and wait for explicit user approval.
2. **References before video.** Establish visual anchors (character turnarounds, location/lighting keys, prop close-ups) as image nodes before spending video budget.
3. **Explicit ordered references.** Number every reference passed to a tool (`@Ref1`, `@Ref2`, `@Ref3`) and state each slot's exact purpose. Text descriptions never substitute for an actually attached image.
4. **Honest inspection only.** Only report visual or audio facts from files you have actually opened, decoded, or played. Mark unreadable or unverified items `Unverified`—never invent visual proof from prompts or filenames.
5. **Preserve takes & masters.** Label every generated output (`V1 · Take 1`, `V1 · Take 2`). Never silently discard prior takes or overwrite a frozen master cut.
6. **Strict single-mode lock for Smart Long Video (`> 10s`).** When breaking past Muse's 10-second single-clip limit, the user must explicitly pick **exactly one** mode—**One-Take** OR **AI Director**—and you must load **only** that mode's specification. Never mix both specs, and never secretly turn a One-Take into multi-angle cuts.

---

## Five-Stage Canvas Workflow

Move through stages in order. If the user brings locked materials (such as an existing character sheet or shot list), confirm those nodes and proceed to the next open stage.

### Stage 1 · Story Beats & Visual Bible (Text Nodes)

Ask only the minimum clarifying questions needed, then output two compact **Text Node Cards**:

- **`[T1 · Story & Beat Sheet]`**: Logline, setting, cast, must-see story events (with causal order), and target duration per beat.
- **`[T2 · Visual & Color Palette]`**: Aspect ratio (`16:9` or `9:16`), mood, lighting contrast (e.g., *cold steel-blue night rain vs. warm sodium-amber station lamps*), camera/film texture, and wardrobe/prop invariants.

Get confirmation on `[T1]` and `[T2]` before creating visual assets.

---

### Stage 2 · Reference Asset Pack (Image Nodes)

Lock the minimal visual anchor set before generating video:

| Node ID | Reference Type | Role |
|---|---|---|
| `[I1]` | **Character Turnaround Sheet** (front, 3/4, side, back, or key facial/costume details) | Locks identity, hair, silhouette, and wardrobe invariants |
| `[I2]` | **Location / Lighting Key Frame** | Locks architecture, spatial layout, depth, and color palette |
| `[I3]` | **Key Prop Close-up** *(optional)* | Locks any plot-critical object (ticket, phone, ring, vehicle) |

Ask whether the user already has images to upload or wants to draft, approve, and generate these reference sheets first. Never promote a drifted or flawed output as the new baseline.

---

### Stage 3 · Node Wiring & Ordered Reference Map

Before generating video, show the dependency graph and exact ordered references for the active node:

```text
[T1 Beat 01] + [I1 Character] + [I2 Location Key] ──► [V1 · Shot 01 (6s)]
[V1 · Shot 01] + [I1 Character] + [I3 Key Prop]   ──► [V2 · Shot 02 (24s · Smart Long Video)]
```

Present the **Ordered Reference Table** (`@Ref1`, `@Ref2`, `@Ref3` + source node + what to preserve vs. ignore) so the user can add, drop, or reorder inputs before prompt lock.

---

### Stage 4 · Duration Routing & Smart Long Video (`≤ 10s` vs. `> 10s`)

Muse's single video generation call is capped at **10 seconds**. Check target duration before finalizing prompts:

| Target Duration | Route | Action |
|---|---|---|
| **`≤ 10s` (Fixed)** | **Standard Single Clip** | Write one camera-ready prompt (framing/motion, subject action, palette/lighting, audio cues). Keep single-clip scope; do not load long-video specs. |
| **`> 10s` up to `30s` (Fixed)** | **Smart Long Video** | Require explicit user selection of **One-Take** OR **AI Director** (never pre-selected, never both). |
| **Auto Duration (`auto`)** | **Smart Long Video (Plan First)** | Run zero-generation pacing design first (**LV20**, below), freeze target seconds & net frames with user approval, then execute the selected mode. |

#### Common Smart Long Video Rules (Apply to Both Modes)

The full rules are in **[references/common-rules.md](references/common-rules.md)** — read it whenever a Smart Long Video mode is used. Items 1–3 below are only reminders; where they differ, the full text wins.

1. **Reverse-calculate from delivered net frames.** Compute `targetFrames = targetSeconds × fps` (e.g., `24 fps` → `20s = 480 frames`). Always budget seam trim/overlap margin and bad-frame allowance. Never assume every generation call yields a full 10 usable seconds.
2. **Zero-indexed half-open intervals `[in, out)`.** Frame `out` is exclusive. For hard cuts, `keptNetFrames = Σ(out - in) - visualOverlapFrames`. Recompute remaining frame deficit after every single clip arrives—never pad short footage by freezing frames, slowing speed, looping, or silently cutting the ending.
3. **Auto-Duration Pacing (`LV20`, Planning Only — Zero Generation).** When the user asks for automatic duration (`10s < duration ≤ 30s`), derive beat-by-beat frame ranges strictly from story action, dialogue, reactions, and readable pauses. Output `seconds`, `fps`, `targetFrames`, `durationReason`, planned per-clip requests, trim/overlap loss, and estimated call count. Never default to `25s`, never chop blindly into 10s multiples, and never stretch to fill a budget.
4. **Core Mode-Specific Production & Acceptance Specs (`references/`, Load Strictly ONE, always together with `references/common-rules.md`):**
   - If the user chooses **One-Take (Single Continuous Viewpoint)** → Read and strictly enforce **[references/long-take-spec.md](references/long-take-spec.md)** (`LV12`–`LV19`: candidate seam & deficit ledger, submitted-input audit, full-file 1× playback scan, audio/video sync ledger, long-shot detail & anti-drift audit, zonal motion/luma/chroma check, non-generative repair ladder up to 3 rounds).
   - If the user chooses **AI Director (Multi-Angle Cut Sequence)** → Read and strictly enforce **[references/director-spec.md](references/director-spec.md)** (`LV7`–`LV11`: per-shot character identity audit, long-shot & re-entry check, post-rework seam re-verification, action causality ledger, key-object trajectory tracking, low-to-high cost rework ladder).
5. **Optional Standalone Chat Add-ons (`addons/`, Load On Demand — Independently Removable):**
   - **LV7–LV20 Slim Index & Strict (Default) / Light Draft Tiers (`addons/lv-index.md`, `#lv-index` `#lv-strict` `#lv-light`)**: **Strict (`#lv-strict`) is the default** so every core anti-failure gate stays active (`AI Director`: `LV7`–`LV11`; `One-Take`: `LV12`–`LV17`), while slim indexing defers only genuinely conditional branches (`LV20` auto-duration plan, `LV18`–`LV19` non-generative repair when `Auto Review & Repair: On`, and Read-Only Blind Audit) until entered. **Light (`#lv-light`)** is **never auto-selected**—activate it only when the user explicitly requests a quick draft pass, and always label the result `DRAFT (Light tier)` (never final accepted delivery).
   - **Six-Part Shot Prompt Blueprint (`addons/prompt-template.md`, `#six-part-shot-prompt`)**: Load only when explicitly refining a rough idea/beat into a camera-ready shot prompt (especially Shot 1) or structuring Segment 2+ continuation prompts. **Never silently rewrite or auto-inject into a user's finished prompt** at generation time.
   - **Silent Continuation Routing & Local Helper Scripts (`addons/continuation-routing.md`, `#continuation-routing` `#local-scripts`)**: Load before Segment 2+ chaining or local assembly. Silently checks whether the active video tool exposes `resume_from_snapshot_id` (never asks the user), applies the mode-safe continuation tree (preferring snapshot only on clean-tail One-Take; falling back to clean-seam reference frames when trimmed or cutting angles), and wires the zero-dependency scripts **`addons/scripts/extract_frames.py`** and **`addons/scripts/stitch_and_audit.py`**.
6. **Single-File Delivery & Honest Capabilities.** If the chat environment supports Python + FFmpeg, use `addons/scripts/extract_frames.py` for frame/seam inspection and `addons/scripts/stitch_and_audit.py` to verify `[in, out)` net frames, render one MP4 with synchronized A/V trimming, and re-decode the **actual delivered file** for frame count, audio sync, and SHA-256. If the chat environment lacks local shell/FFmpeg or 1× playback tools, state the exact limitation, complete every verifiable check, mark unverified checks `Unverified` (never `Pass`), and never mislabel a rough sample as accepted final delivery.

---

### Stage 5 · Mandatory Generation Gate & Review

Before **every** generation dispatch (image or video), present and wait for explicit approval:

```text
GENERATION GATE · [Node ID]
- Mode:       Image / Single Video / Smart Long Video (One-Take | AI Director)
- Spec:       Aspect 16:9 | Target: 24s (576 frames @ 24fps) | Planned Calls: 3 clips (max 10s each)
- References: @Ref1 [I1 Character Sheet] (identity & wardrobe)
              @Ref2 [V1 Shot 01 · Take 1, frame 132] (motion & lighting)
- Options:    Visual Consistency Enhancement: On/Off | Auto Review & Repair: On/Off
- Prompt:     <exact verbatim prompt>
- Next step:  Reply "confirm" to dispatch, or tell me what to revise.
```

After each clip returns:
- Run the active mode's mandatory review tables **proactively** (without waiting for the user to point out flaws).
- If an item fails, follow the mode's rework ladder (never blindly retry with identical inputs, never spend unapproved retake budget).
- Label and preserve every take (`Take 1`, `Take 2`) and let the user decide what advances downstream.

---

## Optional Export to MusePot Workbench

When the user asks to move a chat-developed plan into the **MusePot Workbench**, emit a clean structured block containing:
- **Project Overview** (title, logline, visual palette, mood)
- **Bible Entries** (characters, locations, props, invariants)
- **Shot Table** (shot number, shot size, camera move, target duration, visual description, dialogue, sound, verbatim prompt, and ordered `@Ref` dependencies)
