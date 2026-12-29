<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-en-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-en-light.png" />
  <img width="100%" alt="MusePot · A rainy platform and a train ticket feed into shot 04. Xiaoyu looks up." src="docs/covers/musepot-cover-en-light.png" />
</picture>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">Simplified Chinese</a>
  &nbsp; / &nbsp; <a href="CHANGELOG.md">v1.0.26</a> · <a href="LICENSE">MIT</a>
</p>

# MusePot

Write a scene, plan the shots and cut a film with Muse in your private workspace. The default installation needs no external API key. The optional [Video 2 server adapter](docs/generation-api.md) is off by default and requires separate API access and billing.

**[Browse the product gallery](docs/gallery/README.md)** · [Watch the 24s demo](docs/showcase/en-demo.mp4) · [Set up MusePot in Muse](#set-up-musepot-in-muse) · [Browse release downloads](https://github.com/Chora666/musepot/releases)

- [Storyboard and canvas](#storyboard-and-canvas) · Carry the raincoat and lighting from one shot to the next.
- [Agent on the canvas](#agent-on-the-canvas) · Pick a suggestion and Muse connects it to the source.
- [Video generation and extension](#video-generation-and-extension) · Generate one shot or extend a clip you want to keep.
- [Smart editing](#smart-editing) · Describe a cut in plain language and keep every version.

**[Project home](docs/gallery/en/project-home.png)** puts Canvas and Shots on the first row, with Writing and Materials below. The project tabs follow the same order.

**[Keep creating](screenshots/en/desktop/home.png)** shows only the last project you opened. Phones show the latest still. Tablets and computers fit more stills as space allows. Select the banner to pick up where you left off.

Select [About](screenshots/en/desktop/about.png) at the bottom of the sidebar to see the version, creator, MIT license and GitHub link. When the sidebar is collapsed, select ⓘ. On phones, find [About](screenshots/en/mobile/about.png) at the bottom of Home.

## Making The Late Train

Xiaoyu has missed the last train. She unfolds a ticket with no date. Her phone rings. Across the tracks, she sees the caller.

These recordings use the local prototype with simulated Muse replies, video generation and edits. Live production depends on the models, tools and credits available to your Muse account.

### Storyboard and canvas

[Six shots](docs/showcase/en-shots.png) tell the story. Shot 01 establishes the rain-soaked platform. Shot 02 cuts to the ticket in Xiaoyu’s hands. Open **Smart links** to see suggested references and what each contributes. You can also pin a specific take or work in isolation.

[Confirm video generation](docs/showcase/en-confirm.png) to create a shot group on the canvas. Jump to the group from the shot card to refine its prompt and references. To start on the canvas, select two or more ungrouped nodes and choose **Group as shot**.

![Generate Shot 02, jump to its canvas group and open the ticket shot’s references and prompt](docs/showcase/en-story.gif)

### Agent on the canvas

Choose **＋ → Upload files** in the message box to attach images, video, music, code or other files. You can mix uploads with canvas and library references (12 total, up to 200 MiB per file). Uploads stay out of the library. You can download originals from the conversation. What Muse can read depends on the host.

Click the chat title to [switch conversations](screenshots/en/desktop/agent-history.png) or search titles and messages in the current conversation. Each conversation keeps its own draft. When the workspace supports summaries, Muse can pick up earlier decisions within the same project. You can still look up the original wording.

Ask Muse why a control is disabled on your current page, or ask it to arrange selected storyboard images and videos in order on a new canvas. Use **Show me** to locate a control. Review the [changes](screenshots/en/desktop/workspace-agent.png) before applying them. You can undo the batch from the same card. Rendering requires separate confirmation. Available actions depend on the Muse workspace.

> Suggest two camera angles.

Select the platform still and press `M` to ask Muse. Like the idea of filming a reflection from ground level? Click **+** or drag the suggestion onto the [canvas](docs/showcase/en-canvas.png). Muse creates a text card and connects it to the still. The other idea stays in the conversation. One undo removes the card and its connection.

![Choose the low-angle suggestion from two options and watch the new text card connect to the platform still](docs/showcase/en-agent.gif)

Use the [canvas navigator](docs/showcase/en-navigator.png) at the top right to see your current view. Click the map or drag the frame to move. Tap the percentage to reset zoom to 100%. On phones the map starts [collapsed](docs/showcase/en-m-navigator.png) and closes after you move.

### Video generation and extension

> Make this a 20-second shot.

With a compatible provider, make a 20-second clip in one request. Use a prompt for an uninterrupted tracking shot. Choose **AI director** in chat to plan individual shots and generate only the one you need.

Open a video version and choose **Extend** to add footage. Confirm the extra seconds, preview the join and choose which version to use. Availability depends on your workspace. The separate Meta Model API stays off by default.

### Smart editing

> Cut from the ticket to her face.

Connect images and videos to an **Edit node**. A linked note can supply the brief. Open **Creative templates → Editing & previsualization** in the canvas Agent or choose a single template on the node. Choose a narrative edit, trailer, rhythmic edit, mood montage or tight edit. Choose **Still rough cut** to preview pacing with images in order, hard cuts and no audio. Set a duration or leave it to Muse. Once you confirm, Muse reviews the footage, selects the moments and sets the cut points. Turn on **Auto review & repair** for another pass. The new cut appears on the same card alongside earlier versions. Your originals stay intact.

![Connect two clips, confirm the editing brief and play back the cut from the ticket to Xiaoyu looking up](docs/showcase/en-edit.gif)

## From a first idea to the next scene

- **[AI assistant](screenshots/en/desktop/writing.png)** · Tap the sparkles in a quick note or chat to browse all 16 actions. Try “Polish text”. The result stays in your draft until you save or send it.
- **[Creative templates](screenshots/en/desktop/template.png)** · Choose from 12 templates in the script, storyboard or Agent. Load a script and append the shots you want. Confirm video generation to put them on the canvas.
- **[Genre and direction](screenshots/en/mobile/direction.png)** · Set a project’s genre and camera style from the storyboard or canvas. To try a handheld look for one message, accept the Agent’s suggestion for that message alone.
- **Ideas** · Save “a ticket with no date” once. Turn it into a scene from the project board or ask Muse to draft a six-part shot prompt.
- **Outline and script** · Link the station scene in the outline to its screenplay heading. Jump to the dialogue “Will you come back?” and filter the storyboard by scene.
- **Characters and series bible** · Record Xiaoyu’s short hair and yellow raincoat in the series bible. Each episode inherits those details and keeps its own additions separate.
- **Library** · Organize character stills, locations, props and sounds by use. Collect a favorite take from the storyboard or canvas to use in the next shot.

![Xiaoyu’s character entry and yellow raincoat stills alongside locations, props and sounds in the library](docs/showcase/en-library.png)

### Make a shot with Muse chat

Open the shot’s **More → Manual handoff**. Choose an image, a video or a continuation. Describe each reference and save the files in order. In a Space, confirm each download in the dialog. Copy the instructions and attach the files yourself in Muse chat. If copying is blocked, press ⌘C or Ctrl+C on the selected text, or touch and hold it on mobile. For a continuation, include the previous clip and request only the next segment.

Return to the same shot, preview the result and save it as a candidate. Review it before adopting it. The original stays available. This workflow sends nothing automatically. Check the [Space file limits](docs/space-install.md#手动导回的文件限制) before making a clip.

## Continue on your phone

Open the same workspace to adjust a shot, revise the prompt or preview a take. Choose **Collect** to reuse it in the library or **Download** to save a copy.

<p align="center">
  <a href="docs/showcase/en-m-shots.png"><img width="31%" src="docs/showcase/en-m-shots.png" alt="Adjust a shot" /></a>
  <a href="docs/showcase/en-m-composer.png"><img width="31%" src="docs/showcase/en-m-composer.png" alt="Write a prompt under the video card" /></a>
  <a href="docs/showcase/en-preview.png"><img width="31%" src="docs/showcase/en-preview.png" alt="Preview and save the clip" /></a>
</p>

<details>
<summary>Save a video or hand off a project</summary>

- **Mac app** — Choose **Save Video → Open System Menu → Copy** and press `⌘V` in Finder. If Copy is unavailable, download from the web app with the same account.
- **Mobile** — Save from the full-screen preview. Choose **Save Video** in the system menu if available, or check your downloads in Files.
- **Project handoff** — Choose **Export project ZIP** from the project menu. Unzip it, read the included README and check missing files and sharing permissions. Keep the manifest and media together. Use a workspace backup for full restores.
- **Import a project** — Choose **Projects → New project → Import project ZIP**. Only complete [MusePot v2 packages](docs/project-package.md) are accepted. Confirm the summary to create a separate project. Download the validation report if a check fails. For older packages, update the source workspace and export again.

</details>

## Set up MusePot in Muse

When the available canvas size changes, MusePot fits the workflow into view. Reopening at the same size keeps your saved view. A video can show its cover and loading progress while the original is being verified. If an old cover is blank, a labeled reference image may appear until playback starts. If a private receipt times out, let the read retry before reconnecting.

On a slow connection, the private workspace reads smaller batches and increases the batch size again as transfers stabilize. Allow up to 60 seconds per batch. Leave the tab open during an outage. Setup reconnects automatically. When the same workspace revision is confirmed, the canvas retries interrupted previews. If a preview is still blank, choose **Retry media** on the canvas or **Reload** in the preview. Both read the existing file. Neither starts a generation.

Keep the canvas video preview open during an outage. Once the first part has loaded, MusePot can reuse checked parts and continue playback after it confirms the connection and file. If the player is rebuilt, the same dialog remembers the position and whether you paused. Closing the dialog clears this position.

Private video results can start playing while the rest of a compatible MP4 loads. Wait for verification before downloading the original. If the file lookup times out, the workspace checks the project revision before retrying.

During a disconnection or after 45 seconds between views, opening a result, playing a video, reading diagnostics or checking the connection can briefly return focus to Muse. The workspace immediately requests focus back. Browser support varies.

When a private workspace opens, it loads projects first. The canvas then restores in three stages. Choose **Retry read** after a temporary error or open **Read log** to check recent timings. The log stays in page memory and clears on refresh.

If the connection drops, leave the page open. MusePot keeps your drafts and automatically sends read-only checks to the same space over its private channel. It never resubmits a change when the save result is unknown. If recovery stalls, select **Check connection** and verify what was saved before submitting again. Open **View drafts** and copy your text before closing. If your browser allows session storage, reloading the same private installation in the same tab can restore a local draft for review. It will wait for you to save it.

**For personal use**, see the [quick start in Chinese](docs/private-install.md). Attach the full ZIP or all numbered ZIP parts, then paste the matching 安装提示词.txt into one private chat. Complete setup on the owner page. Keep the original space to reopen your projects. For reference images and video, review the inputs and select **Delegate to Muse** where available. Only selected original images are used. Larger files require a temporary, task-specific read. If verification fails, generation stops. The agent may access account context and consume credits. Keep the canvas open to collect the result. Manual handoff and file import remain available. If the host loses task status, check the original task and explicitly import the matching staged file. Recovered files stay marked as unconfirmed.

**For platform verification and handover**, leave private installation unconfirmed. Use release links only once the matching version is published.

For a new personal workspace, verify the build label and select **Install and open private workspace** once. Keep the page in front while the app runs its check, saves and reads back both records and opens the studio. This permanently selects private mode and never starts generation. No receipt exchange is needed. If interrupted, reopen to check saved progress before taking any further action.

For individual receipts, a trial or platform verification, expand **Step-by-step verification or trial**. Verify the build label, check the box and select **Run setup check** once. Reopen and compare the saved time. You can explicitly authorize an assistant to operate your signed-in owner page. Record who acted and the scope of consent. Stop here for a check only. If you also authorize two installation records, select **Authorize first installation record**, copy receipt 1, then confirm the readback. Copy receipt 2, close and reopen the space and copy again. Return all three receipts in the original private chat. If copying is blocked, copy the selected text manually. Progress stays at 0% and the studio remains closed. After an interruption, refresh to read the result without resubmitting.

If you choose private mode after step-by-step verification, check all three receipts, choose **Set up private workspace**, read the terms, check the box and select **Confirm private installation**. Reopen the same space and select **Open private workspace** to continue your projects. This owner-only choice persists without a time limit and cannot switch to platform delivery in place. In Canvas, add an image node, enter a prompt and preview the request. Confirm once only if you accept the unknown cost. Reopening the canvas automatically checks pending images against their original receipts. If an image is still missing, select **Check result**. If the file cannot be verified, keep the original task and avoid resubmitting. Reference inputs and video require separate host support. Platform verification is tracked separately. You may skip the trial. Seal any existing trial and reopen before installing. See the [private installation guide](docs/space-install.md#私人安装).

For a short trial before choosing private installation, verify the receipts and obtain separate consent before selecting **Review private trial**. The one-time trial lasts 60 minutes. Use fictional data only. Follow the [trial checklist](docs/space-install.md#私有试用) to test Quick start, reopen and seal. Sealing is permanent. Samples stay separate from the production workspace. **Back to setup** stays on the page. If you see **Workspace ready** after an authorized handover, close and reopen the space before using it.

“Waiting for the first update” means the private installation ledger has no records yet. Check the server build label with Muse in the original chat. Refreshing only reads progress.

Setup may take several hours. Muse checks the progress view first and uses the language of your request (Chinese or English), falling back to your device’s primary language. During setup, it can show [installation progress](screenshots/en/desktop/install.png) and an [expandable report](screenshots/en/mobile/install.png) if your host supports private pages before the studio is ready. Otherwise, follow the same steps in your private side chat. Where supported, Muse prepares the interface, data and checks in parallel. If this is unavailable or interrupted, standard setup continues from verified progress. The percentage counts verified steps. Blue means passed, amber means limited and red means failed. When you see “Waiting for your confirmation”, return to the private Muse chat to respond. During the first installation, opening or refreshing the space shows progress. Choose **Reconnect** if updates stop. The studio opens automatically once handover is confirmed. The report appears after the first successful sync. If updates stop, the page labels the last synced progress. Select Reconnect to try again.

**Use the repository link or the full v1.0.26 ZIP.**

**If you see an execution-risk warning, return to the original private chat.** Processing the package can run untrusted code. Review the source, version, warning and proposed action. You can stop and keep your progress. Muse can resume at the paused step only with your explicit consent and platform permission. Keep the existing space and upload. See the [confirmation procedure in Chinese](docs/space-install.md#执行风险确认).

The full release includes [prebuilt Hatch wiring](docs/space-install.md#hatch-安装). New v1.0.26 private installs store images and videos up to 32 MiB in chunks. Older two-table spaces keep the 192 KiB file limit. Business snapshots remain limited to 512 KiB. With verified chunk storage in both spaces, the server can transfer images and videos up to 32 MiB each. The workspace checks for missing chunks up to twice after a temporary interruption. If the upload still stalls, keep the same file and resume when connected. Returning to the canvas checks pending jobs without submitting a new generation. If the final save is unconfirmed, check the candidates first.

If you attach the full ZIP, Muse should use it directly. The builder needs the [original frontend files and six server modules](docs/space-install.md) and must return both JSON records. First-time installation testers can copy the [test prompt in Chinese](docs/zero-history.txt), which includes the repository link and instructions for documenting permission requests.

Send this to Muse in your main chat. Muse opens a private side chat for installation and verification. It reuses the same chat for that task. You can also start in a private side chat. If Muse cannot read the repository, [install from an attachment](#install-from-an-attachment).

```text
https://github.com/chora666/musepot

Open one private side chat to install MusePot. Reuse it for this task. If already in a private side chat, continue here.
If you or the builder receive an execution-risk warning, pause and explain the risk, current progress and next action here.
Resume only with my explicit consent and platform permission. Verify the same package and target first. Do not repeat a build.
Pin tag v1.0.26. Start with MUSE.md and follow the feature map
to build MusePot in my private space, visible only to me.
Use the matching ZIP's hatch/ files for the UI, private actions and storage.
Verify the originals and the installed build per docs/space-install.md. Configure only the copy of target.ts.
Use the bundled server modules for progress sync and service routing.
Keep the workspace locked pending independent handover approval. Exclude all test controls.
Use samples only in an isolated copy. Wire all available writing, Agent,
image, video and editing services. Prioritize reference images and video generation.
Check video extension separately. Transcription and dictation are optional.
Follow ACCEPTANCE.md in an isolated copy. Stop before any live call, delegation or charge.
Check read-only answers and multi-step tasks separately. Verify delegation scope and callback identity.
Report evidence, missing connections and untested features separately.
Ask separately before generating, spending credits, sharing
publicly or enabling automatic updates.
```

### Install from an attachment

1. If Muse cannot open the repository, find the version you selected on the [Releases page](https://github.com/Chora666/musepot/releases). Download its full MusePot ZIP. If that version is unpublished, ask the maintainer for the matching ZIP.
2. Upload the ZIP as is in the chat where you sent the setup instructions. If the ZIP is too large or cannot be extracted, use the same version’s single-file Markdown guide for preflight only. Installation still requires the matching source files.
3. Send this follow-up message to Muse.

> Please install MusePot using the materials I provided. If you or the builder receive an execution-risk warning, pause and explain the risk. Wait for my explicit consent and platform permission before continuing. Start with MUSE.md, check the version and follow my original instructions. If setup is underway, verify the existing space and resume at the first unfinished step. List any missing files or sections by name.

The `-Backend.zip` package contains verification tools only. It cannot install the studio on its own.

<details>
<summary>Run locally with Node.js and FFmpeg</summary>

Install Node.js 22.5+ and FFmpeg. Run `npm ci` once from the repository root. Start a server, then open its address on the same device.

- `npm run demo` → `http://127.0.0.1:5197/` opens *The Late Train* with simulated generation. The sample resets on each launch.
- `npm run prototype` → `http://127.0.0.1:5196/` starts with an empty workspace and saves projects in `prototype/data/`. Stop the server and back up this directory before upgrading.

Live generation requires a [Muse integration](docs/generation-api.md).

</details>

## Documentation

[Build guide](MUSE.md) · [Feature map](docs/feature-map.md) · [Product spec](HANDOFF.md) · [Acceptance checklist](ACCEPTANCE.md) · [Backend verification](verification/README.md)

[Muse workspace field tests](https://github.com/Chora666/musepot/blob/main/docs/muse-space-field-tests.md) · Setup results, hands-on tests and open questions (Chinese, with an English summary).

<details>
<summary>Development, maintenance and tests</summary>

[Prototype](prototype/README.md) · [Sample walkthrough](docs/simulation.md) · [Data model](docs/data-model.md) · [Performance](PERFORMANCE.md) · [Visual guide](visual-spec/README.md) · [Built-in rules](skills/README.md) · [Editing](skills/musepot-editor/SKILL.md) · [Upgrades](UPGRADE.md)

Install the browsers and run checks from the repository root. The full suite also requires Python 3.10+.

```sh
npx playwright install chromium webkit
npm run typecheck
npm run verify:reference
npm test
```

Local tests run on isolated data. Verify the live Muse workspace separately with permission.

</details>

[MIT](LICENSE) © 2026 chora666
