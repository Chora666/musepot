# Six-Part Shot Prompt Blueprint (`MusePot Canvas Workflow`)

> **Modular Add-on (`addons/`) · Tag Index `#six-part-shot-prompt` `#shot-prompt` `#video-prompt`**
> Explicit AI polish / prompt-structuring blueprint (also exposed in MusePot Workbench AI polish menus and queryable by the Sidebar Agent via `docs/agent-skill-index.json` / `GET /api/ai/index?tag=six-part-shot-prompt`). **Never auto-injected at image or video generation time.**

Use this reference to draft camera-ready prompts from loose creative briefs, beat sheets, or **Segment 2+ continuation briefs**.

> **User-Draft Preservation Rule (Mandatory)**
> If the user has already written a finished, specific prompt (or locked canvas prompt), **do not silently rewrite, pad, or replace it** with this template. Expanding a terse user prompt without permission injects unrequested wardrobe, camera moves, or dialogue and causes creative drift. Use this blueprint only when:
> 1. Drafting a new shot from a rough idea or `[T1]`/`[T2]` nodes,
> 2. Structuring an internal **Segment 2+ continuation prompt** from observed prior footage (without inventing new plot beats), or
> 3. The user explicitly asks you to structure or refine their prompt (always show the proposed revision at the Generation Gate before dispatch).

---

## Honest Capability Boundary

Before drafting, keep two realities explicit:
- **Text cannot lock a face or room on its own.** Whenever a character's face/wardrobe or a specific location must stay consistent across clips, attach real visual anchors (`@Ref1`, `@Ref2`, `@Ref3`). Never promise strict identity lock from text alone.
- **Respect tool input limits (`LV13`).** Place unbreakable constraints (framing, `@Ref` role bindings, starting pose/motion, and hard prohibitions) near the **top** of the prompt so nothing critical gets truncated or diluted.

---

## The Six-Part Blueprint

Keep each section concrete, visual, and observable—prefer physical motion and lighting cues over abstract adjectives.

| Part | What to Specify | Avoid |
|---|---|---|
| **1. Format & Grade** | Aspect ratio (`16:9` / `9:16`), clip length (`≤ 10s`), lens/film feel, pacing | Vague buzzwords ("cinematic masterpiece", "ultra HD") |
| **2. Subject & `@Ref` Anchors** | Exact slot mapping (`@Ref1` identity & wardrobe, `@Ref2` location & lighting, `@Ref3` prop) + invariants | Re-describing details that contradict an attached `@Ref` image |
| **3. Setting & Spatial Axis** | Layout, foreground/background landmarks, left-to-right orientation, key light direction & palette contrast | Ambiguous geography that lets the camera flip the 180° axis |
| **4. Timed Beats** | `2–3` observable beat windows (e.g., `0–3s`, `3–7s`, `7–10s`) with clear physical start, middle, and end states | Stuffing 5+ plot events into a single 8–10s clip |
| **5. Camera Language** | Framing (wide/medium/close-up), eye-level height, movement path, constant vs. eased speed | Leaving camera motion unspecified when continuity matters |
| **6. Audio & Prohibitions** | Ambient bed, synchronized action sounds (footsteps, latch click, rain), optional dialogue + explicit **Do Not** constraints | Unspecified sudden cuts, repeating prior beats, or on-screen text |

---

## Mode-Specific Templates

### Template A · Standard Single Clip (`≤ 10s`)

```text
[Format] 16:9, 8s, moody 35mm night cinematography, natural film grain.
[Subject & Refs] @Ref1 locks the woman's face, dark bob hair, and mustard raincoat; @Ref2 locks the wet commuter train platform and sodium-amber overhead lamps.
[Setting] Empty rain-slicked station platform, tracks on frame right, wooden bench on frame left; cold steel-blue rain haze contrasting with warm amber pools under the awning.
[Timed Beats]
- 0–3s: She walks steadily left-to-right past the wet bench, raindrops catching her shoulders.
- 3–6s: She slows near the yellow platform line and raises a folded paper ticket to chest height with her left hand.
- 6–8s: Distant warm headlight glow reflects across the wet rails as she glances down the track, holding calm stillness.
[Camera] Eye-level medium-wide tracking shot moving parallel at constant walking pace, easing to a gentle settle at 6s.
[Audio & Prohibitions] Steady rainfall, soft rubber-sole footsteps on wet concrete, distant low rail hum; no dialogue. Do not cut angles, do not change raincoat color, no text overlays or watermarks.
```

---

### Template B · One-Take Segment 1 (Establish Trajectory & Clean Handoff Window)

Design the final `1.5–2s` of Segment 1 as a **smooth, readable handoff zone** (constant-velocity motion or motivated pause—never mid-turn, mid-occlusion, or right at object impact).

```text
[Format] 16:9, 10s, single continuous camera take, grounded natural motion.
[Subject & Refs] @Ref1 locks the courier's identity, slate jacket, and leather satchel; @Ref2 locks the narrow alley and neon reflections.
[Setting] Damp cobblestone alley leading toward a lit glass bakery door on frame center-right; cool cyan sky spill from above, warm amber light spilling from the bakery window ahead.
[Timed Beats]
- 0–4s: Courier walks briskly away-right from the alley mouth at steady stride, satchel steady on left hip.
- 4–8s: He passes the green dumpster on frame left, right hand reaching smoothly toward his jacket pocket without breaking stride.
- 8–10s: Continuous steady forward walk toward the bakery door—keep his right hand visible at waist height entering a smooth straight trajectory (clean handoff window; do not open the door yet).
[Camera] Single unbroken behind-right over-shoulder tracking shot at eye level, constant forward speed, zero cuts or whip-pans.
[Audio & Prohibitions] Even rain patter, steady footsteps on wet cobbles, faint distant street hum. Do not cut to another angle, do not jump ahead to opening the door, do not spawn extra pedestrians.
```

---

### Template C · One-Take Segment 2+ Continuation (Observed-Footage Skeleton)

Draft **strictly from actual decoded footage** of Segment `N` (verified via `scripts/extract_frames.py`). Never invent new plot detours or re-describe already finished beats as upcoming actions.

```text
[Continuation Lock] Single unbroken take continuing directly from @Ref1 (last clean motion frames of Segment 1) with @Ref2 strictly anchoring face and wardrobe invariants. Frame 1 begins already in motion—never restart from a standstill.
[Observed Progress Already Completed] The courier has already passed the green dumpster on frame left; his right foot has just planted and his right hand is rising past waist height toward the brass door handle.
[Next Timed Beats]
- 0–3s: Continue the exact forward stride at the same speed; right hand meets the brass handle and pushes the bakery door inward smoothly.
- 3–7s: Warm amber interior light washes over his jacket as he steps across the threshold, bell chiming once above the door.
- 7–10s: He pauses two steps inside beside the counter, looking toward the lit display case as the door swings gently shut behind him.
[Camera] Preserve the exact behind-right eye-level tracking distance and forward glide through the doorway, easing to a gentle halt at 7s.
[Audio & Prohibitions] Continuous rain muffling as the door closes, crisp brass bell chime at 4s, warm indoor silence. Do not return behind the dumpster, do not re-approach the door, do not cut to an interior reverse shot, do not alter jacket or satchel.
```

---

### Template D · AI Director Multi-Angle Shot (Cut-Motivated)

Every cut must introduce **new visual information** while respecting screen direction, 180° axis, and exact action phase (`preparation → contact → completion → release`).

```text
[Shot & Cut Motivation] Shot 02 (6s, 16:9) — cut from exterior wide approach to interior same-side medium close-up to reveal the baker's reaction as the door opens.
[Subject & Refs] @Ref1 locks the baker's face, flour-dusted apron, and rolled sleeves; @Ref2 locks the courier's slate jacket and wet hair; @Ref3 locks the warm wooden bakery counter and glass door layout.
[Spatial Axis & Continuity] Camera remains on the same side of the doorway axis: glass door on frame right, wooden counter on frame left. In Shot 01, the courier's right hand just touched the exterior brass handle (contact phase)—start Shot 02 as the door swings inward from frame right.
[Timed Beats]
- 0–2s: Glass door swings open from frame right; overhead brass bell rings once as the courier steps in, shaking rain off his collar.
- 2–6s: Baker looks up from the wooden counter on frame left, pauses mid-motion holding a paper bag, and offers a brief tired nod.
[Camera] Eye-level medium shot slightly angled along the counter, subtle slow push-in toward the baker's expression.
[Audio & Prohibitions] Crisp door bell chime at 0.5s, muffled rain outside cutting down as the door closes, quiet warm room tone. Do not re-show the courier walking down the alley, do not mirror left/right layout, do not alter apron or jacket colors.
```
