<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-en-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-en-light.png" />
  <img width="100%" alt="MusePot · Two paper swallow references and five story beats. Send Muse the link and “Help me install this project”." src="docs/covers/musepot-cover-en-light.png" />
</picture>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  &nbsp; / &nbsp; <a href="CHANGELOG.md">v1.0.36</a> · <a href="LICENSE">MIT</a>
</p>

# MusePot

A private filmmaking workspace for Muse. Connect scripts, storyboards and references on an infinite canvas, then generate shots, compare takes and cut a short film.

**[Explore the gallery](docs/gallery/README.md)** · [Setup guide](#set-up-musepot-in-muse) · [Releases](https://github.com/Chora666/musepot/releases)

**Install in Muse** · Send these two lines together in a private Muse chat.

```text
https://github.com/Chora666/musepot
Help me install this project
```

中文直接发仓库链接和「帮我安装这个项目」。[中文安装指南](docs/private-install.md)

Muse checks the [latest stable release](https://github.com/Chora666/musepot/releases/latest) for you. Review any platform warnings. When Muse says the space is ready, open **MusePot** in the sidebar or Library → Spaces to finish private setup. No API key or media generation is needed.

**For Muse** · Follow [INSTALL.md](INSTALL.md). Keep replies and confirmation buttons short. Explain the decision, any risks and the next step. Keep package selection and verification details in the install record unless requested or needed for a decision. Pause at each platform warning.

<details>
<summary>Already installed? Upgrade in place and keep your projects</summary>

Send these two lines in your original Muse chat. Muse checks [compatibility](UPGRADE.md) first, then waits for your approval before backing up and upgrading the existing space. Read-only verification must never start a builder or use edit. Missing evidence stays unverified.

```text
https://github.com/Chora666/musepot
Upgrade my existing workspace to the latest stable release
```

You can also open About → Check for updates. Daily checks are opt-in. The setting is saved in your private space. Checks run only while the workspace is visible. If the host cannot reach GitHub, open the release link in About.

Open **About** at the bottom of the sidebar or the mobile Home page for the version, setup details and read log.

</details>

## Spring, by Post

A red paper swallow carries a golden seed across a snowbound town. Its destination is the bare tree beside the clock tower.

| 01 · Snow at dawn | 02 · First bloom |
|:---:|:---:|
| [![Snow at dawn](docs/showcase/spring/snow.webp)](docs/showcase/spring/snow.webp) | [![First bloom](docs/showcase/spring/bloom.webp)](docs/showcase/spring/bloom.webp) |

Both reference images were generated in the MusePot v1.0.35 web workspace. A text prompt established the snowbound town. Using that image as a reference kept the red wings and clock tower in the second view.

Connect both images and a five-beat script to one video card. Set the frame to 16:9 and the duration to 30 seconds. The first image sets the scene at dawn. The second captures the first bloom. The script describes the swallow’s flight from the windowsill to the branch.

Confirm generation and MusePot brings the finished video back to the same card, where you can preview it, compare takes and download your favorite.

[![Canvas walkthrough with two linked images and a script feeding one video card](docs/showcase/spring/en-canvas.png)](docs/gallery/README.md)

[**Explore the gallery →**](docs/gallery/README.md)

### Make a shot with Muse chat

Open the shot’s **More → Manual handoff**. Choose an image, a video or a continuation. Describe each reference and save the files in order. In a Space, confirm each download in the dialog. Copy the instructions and attach the files yourself in Muse chat. If copying is blocked, press ⌘C or Ctrl+C on the selected text, or touch and hold it on mobile. For a continuation, include the previous clip and request only the next segment.

Return to the same shot, preview the result and save it as a candidate. Review it before adopting it. The original stays available. This workflow sends nothing automatically. Check the [Space file limits](docs/space-install.md#手动导回的文件限制) before making a clip.

<details>
<summary>More ways to create</summary>

### From idea to storyboard

Save “How far can one seed carry spring?” on the idea board and turn it into a scene. Use a creative template to break the script into shots and append the ones you want. Record the swallow’s folds, tail and color in the series bible and save its reference image to the library.

Use **Smart links** in the storyboard to find reusable references. On the canvas, select two or more ungrouped nodes to turn them into a storyboard shot.

### Agent on the canvas

In your private workspace, ask Muse to turn a note into a text card or select a card and ask for a rewrite. Review the proposed change before applying it. If you have no canvas open, the preview tells you whether a new project or canvas will be created.

Choose **＋ → Upload files** to include up to 12 files and references combined. With split storage, JPEG, PNG, WebP, MP4 and WebM files can be up to 64 MiB each. Other files are limited to 192 KiB. Open **Home → Data → Trash** to see the space used and permanently delete items you no longer need. Permanent deletion cannot be undone. Chat sends previews of up to four selected images to Muse and reads up to 2,000 characters per text attachment. When chat creates a still, the linked script stays on the canvas without being appended to the prompt. Manually linked text still guides generation. Click once to download originals in a desktop browser. Voice is unavailable in private chat.

Select a card or attach a JPEG, PNG or WebP and ask for an image or an eight-second video. Review the new card and its references before confirming generation. Depending on the host, MusePot submits the request directly or delegates it to Muse. This may use credits. Check the original task if the result is uncertain. Delegated tasks can report a busy model, insufficient quota or a generation timeout. If a file transfer fails, select **Check result** and ask Muse about the original file before generating again.

**Other deployments** may support additional agent actions depending on the host.

Click the chat title to switch conversations or search titles and messages in the current conversation. Each conversation keeps its own draft. When the workspace supports summaries, Muse can pick up earlier decisions within the same project. You can still look up the original wording.

### Editing and extension

Connect images or clips to an Edit node. Choose **Still rough cut** to check pacing with stills. If your host supports **Extend**, open a video version and review the extra duration before confirming. The original stays available.

</details>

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
