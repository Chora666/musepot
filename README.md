<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-en-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-en-light.png" />
  <img width="100%" alt="MusePot · From script to screen. A script and an AI image of a rainy platform feed a video node above a six-shot timeline. Send Muse the link and “Help me install this project”." src="docs/covers/musepot-cover-en-light.png" />
</picture>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">Simplified Chinese</a>
  &nbsp; / &nbsp; <a href="CHANGELOG.md">v1.0.35</a> · <a href="LICENSE">MIT</a>
</p>

# MusePot

A private filmmaking workspace for Muse. Connect scripts, storyboards and references on an infinite canvas, then generate shots, compare takes and cut a short film.

**Install in Muse** · Send these two lines together in a private Muse chat.

```text
https://github.com/Chora666/musepot
Help me install this project
```

中文直接发仓库链接和「帮我安装这个项目」。[中文安装指南](docs/private-install.md)

Muse checks the [latest stable release](https://github.com/Chora666/musepot/releases/latest) for you. Review any platform warnings. When Muse says the space is ready, open **MusePot** in the sidebar or Library → Spaces to finish private setup. No API key or media generation is needed.

**For Muse** · Follow [INSTALL.md](INSTALL.md). Keep replies and confirmation buttons short. Explain the decision, any risks and the next step. Keep package selection and verification details in the install record unless requested or needed for a decision. Pause at each platform warning.

**Already installed?** Send these two lines in your original Muse chat. Muse checks [compatibility](UPGRADE.md) first, then waits for your approval before backing up and upgrading the existing space. Read-only verification must never start a builder or use edit. Missing evidence stays unverified.

```text
https://github.com/Chora666/musepot
Upgrade my existing workspace to the latest stable release
```

You can also open About → Check for updates. Daily checks are opt-in. The setting is saved in your private space. Checks run only while the workspace is visible. If the host cannot reach GitHub, open the release link in About.

**[Browse the product gallery](docs/gallery/README.md)** · [Watch the 24s demo](docs/showcase/en-demo.mp4) · [Set up MusePot in Muse](#set-up-musepot-in-muse) · [Browse release downloads](https://github.com/Chora666/musepot/releases)

- [Storyboard and canvas](#storyboard-and-canvas) · Carry the raincoat and lighting from one shot to the next.
- [Agent on the canvas](#agent-on-the-canvas) · Pick a suggestion and Muse connects it to the source.
- [Video generation and extension](#video-generation-and-extension) · Generate one shot or extend a clip you want to keep.
- [Smart editing](#smart-editing) · Describe a cut in plain language and keep every version.

**[Project home](docs/gallery/en/project-home.png)** puts Canvas and Shots on the first row, with Writing and Materials below. The project tabs follow the same order.

**[Keep creating](screenshots/en/desktop/home.png)** shows only the last project you opened. Phones show the latest still. Tablets and computers fit more stills as space allows. Select the banner to pick up where you left off.

Select [About](screenshots/en/desktop/about.png) at the bottom of the sidebar to see the version, creator, MIT license and GitHub link. When the sidebar is collapsed, select ⓘ. On phones, find [About](screenshots/en/mobile/about.png) at the bottom of Home. In a private workspace, [About](docs/installation/about-390.png) also contains Setup details and the read log.

## Making The Late Train

Xiaoyu has missed the last train. She unfolds a ticket with no date. Her phone rings. Across the tracks, she sees the caller.

These recordings use the local prototype with simulated Muse replies, video generation and edits. Live production depends on the models, tools and credits available to your Muse account.

### Storyboard and canvas

[Six shots](docs/showcase/en-shots.png) tell the story. Shot 01 establishes the rain-soaked platform. Shot 02 cuts to the ticket in Xiaoyu’s hands. Open **Smart links** to see suggested references and what each contributes. You can also pin a specific take or work in isolation.

[Confirm video generation](docs/showcase/en-confirm.png) to create a shot group on the canvas. Jump to the group from the shot card to refine its prompt and references. To start on the canvas, select two or more ungrouped nodes and choose **Group as shot**.

![Generate Shot 02, jump to its canvas group and open the ticket shot’s references and prompt](docs/showcase/en-story.gif)

### Agent on the canvas

In your private workspace, ask Muse to turn a note into a text card or select a card and ask for a rewrite. Review the proposed change before applying it. If you have no canvas open, the preview tells you whether a new project or canvas will be created.

Choose **＋ → Upload files** to include up to 12 files and references combined. With split storage, JPEG, PNG, WebP, MP4 and WebM files can be up to 32 MiB each. Other files are limited to 192 KiB. Chat sends previews of up to four selected images to Muse and reads up to 2,000 characters per text attachment. When chat creates a still, the linked script stays on the canvas without being appended to the prompt. Manually linked text still guides generation. Click once to download originals in a desktop browser. Voice is unavailable in private chat.

Select a card or attach a JPEG, PNG or WebP and ask for an image or an eight-second video. Review the new card and its references before confirming generation. Depending on the host, MusePot submits the request directly or delegates it to Muse. This may use credits. Check the original task if the result is uncertain.

**Other deployments** may support additional agent actions depending on the host.

Click the chat title to [switch conversations](screenshots/en/desktop/agent-history.png) or search titles and messages in the current conversation. Each conversation keeps its own draft. When the workspace supports summaries, Muse can pick up earlier decisions within the same project. You can still look up the original wording.

The card animates while Muse works. It shows confirmed chunks as the file is saved. Duplicate a failed card to keep the inputs without starting another job. Select its status to check progress. If Muse reports a failed generation, the card shows the reason. If the result is unclear, check the original task before taking further action. If the task expires without a file, ask Muse for the original and choose **Recover existing output**. Do not generate it again.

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

1. **Send the link.** Use the two lines above. Muse checks the complete release ZIP and prepares one private space. Already installed? Reopen the original space in Library / Spaces to keep your projects.
2. **Review prompts.** Muse and its builder may each show an [execution warning](docs/space-install.md#执行风险确认). Check the source, version and proposed action each time. If interrupted, check the existing task first.
3. **Open MusePot.** Keep the page in front while the workspace checks ownership and saves both records. No receipts to copy. If the sidebar entry is missing, open the same space in Library → Spaces. For an older installation, ask Muse to move your existing space to the sidebar without reinstalling.

If downloads are blocked, use the matching [full ZIP or all numbered parts](docs/private-install.md). Private setup is permanent for this space. For manual setup, a trial or platform acceptance, tell Muse before the build. See the [verification guide](docs/space-install.md) and [test instructions](docs/zero-history.txt).

### Generate and recover a take

Connect text and images to an image or video node. Review the inputs before confirming. Where supported, choose **Delegate to Muse** to bring the result back to that node. The agent may access account context and consume credits. [Manual handoff](#make-a-shot-with-muse-chat) is also available. The separately billed [Video 2 server adapter](docs/generation-api.md) is off by default.

If a video upload loses its connection, keep the private canvas open. MusePot waits up to five minutes and sends only missing parts once it confirms the same project revision. After a reload, check the card before selecting the same file again. Videos your browser can decode get a saved poster.

Compatible MP4s can start playing while they load. Leave the preview open during an outage so it can check the project revision, fetch missing parts and resume. Slow networks may still cause stalls. **Retry media** and **Reload** read existing files. Check the original task and any drafts before resubmitting a save or generation. [File limits and recovery](docs/space-install.md#手动导回的文件限制)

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

[MIT](LICENSE) © 2026 chora666 · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Demo assets](ASSETS.md)
