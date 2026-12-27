# Install

[繁體中文](INSTALL.md)

There are two parts: install the skill (it teaches the AI what to do) and connect MindThread (it lets the AI really schedule and publish). With only the first part, voice learning, calendars and drafting already work.

You need Node.js 18.17 or newer (Claude Code, Codex and Cursor use it to run the check scripts). Installing with `npx skills add` needs 22.20 or newer. There are no packages to install.

## Part one: install the skill

### Claude Code, Codex and Cursor: one line

```bash
npx skills add ppcvote/threads-autopilot
```

- It installs into the current project. Add `-g` to have it in every project.
- For just one of them, add `-a claude-code`, `-a codex` or `-a cursor`.
- This uses the open source [skills](https://www.npmjs.com/package/skills) tool. It needs Node.js 22.20 or newer and is the same on macOS, Linux and Windows. The tool sends anonymous install statistics. Set the environment variable `DISABLE_TELEMETRY=1` first if you do not want that.
- The main skill file is in Traditional Chinese and points English users to `SKILL.en.md`, which is installed next to it.

Open a new conversation and say "learn my Threads voice".

### Claude Code: as a plugin instead

The plugin installs the skill and the MindThread connection together. It needs Claude Code 2.1.275 or newer. Type this in Claude Code:

```
/plugin install threads-autopilot --marketplace ppcvote/threads-autopilot
```

Then type `/mcp`, pick mindthread and sign in. With the plugin you need neither the line above nor `claude mcp add`.

### Without npx: copy by hand

Claude Code on macOS and Linux:

```bash
git clone https://github.com/ppcvote/threads-autopilot.git
mkdir -p ~/.claude/skills
cp -r threads-autopilot/skills/threads-autopilot ~/.claude/skills/
cp ~/.claude/skills/threads-autopilot/SKILL.en.md ~/.claude/skills/threads-autopilot/SKILL.md
```

Claude Code on Windows PowerShell:

```powershell
git clone https://github.com/ppcvote/threads-autopilot.git
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
Copy-Item -Recurse ".\threads-autopilot\skills\threads-autopilot" "$env:USERPROFILE\.claude\skills\threads-autopilot"
Copy-Item -Force "$env:USERPROFILE\.claude\skills\threads-autopilot\SKILL.en.md" "$env:USERPROFILE\.claude\skills\threads-autopilot\SKILL.md"
```

The last line swaps in the English edition of the skill. For Codex, replace `.claude` with `.codex`. For one project only, copy the folder into that project's `.claude/skills/`.

### ChatGPT

Open [prompts/chatgpt-instructions.en.md](prompts/chatgpt-instructions.en.md) and paste the marked block into the instructions of a project or a custom GPT.
This version has no local check scripts. The rules are in the instructions and ChatGPT checks them itself.

### Muse (in testing)

Open [prompts/muse-instructions.en.md](prompts/muse-instructions.en.md) and follow its two steps.
The custom connector flow in Muse is still being verified and the steps may change.

## Part two: connect MindThread

Sign up at https://mindthread.tw and connect your Threads account. Signup comes with a 14-day trial and needs no credit card.

### Claude Code

By signing in (recommended, no key to handle):

```bash
claude mcp add --transport http mindthread https://mindthread.tw/api/mcp
```

Then type `/mcp` in Claude Code, pick mindthread and sign in. The consent page lets you choose how much to allow.

With a key (create one under Settings, API keys on mindthread.tw):

```bash
claude mcp add --transport http mindthread https://mindthread.tw/api/mcp --header "Authorization: Bearer mt_test_your_key"
```

Start with a test key (it begins with `mt_test_`): accounts and settings are real, top posts come back as sample data (paste your own posts for voice learning), writes are simulated and nothing reaches Threads. Switch to a live key once the flow looks right.

### Codex

Add this to `~/.codex/config.toml`:

```toml
[mcp_servers.mindthread]
command = "npx"
args = ["-y", "mindthread-mcp"]
env = { MINDTHREAD_API_KEY = "mt_test_your_key" }
```

### Cursor

Add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "mindthread": {
      "url": "https://mindthread.tw/api/mcp",
      "headers": { "Authorization": "Bearer mt_test_your_key" }
    }
  }
}
```

Cursor connects with a key for now. Signing in is not supported there yet.

### ChatGPT

On plans with custom connectors: open connectors in settings, add a custom connector with the URL `https://mindthread.tw/api/mcp` and sign in with your MindThread account.
Without custom connectors, scheduling falls back to a manual posting checklist.

### Muse (in testing)

See [prompts/muse-instructions.en.md](prompts/muse-instructions.en.md).

### Any other MCP client

- Remote: `https://mindthread.tw/api/mcp` with the header `Authorization: Bearer <key>`.
- Local: command `npx`, arguments `-y mindthread-mcp`, environment variable `MINDTHREAD_API_KEY`.

## Key permissions

Under Settings, API keys on mindthread.tw, every permission is allow, ask or deny.

| You want | Preset | Effect |
|---|---|---|
| A rehearsal where nothing is really posted | Test key | Writes are simulated |
| Ask me before scheduling, publishing now or sending replies | Standard (the default for live keys) | You get a confirmation link every time |
| The AI may schedule, but asks before publishing now or sending replies | Standard, with scheduling changed to allow | Posts scheduled 30 minutes or more ahead are not asked about |

Asking before scheduling is the default for keys and connections made since server 1.23.0. Older standard keys keep their setting and schedule without asking.

Whatever you choose, this skill puts posts into the review queue by default.

## Check that it works

Say to the AI:

```
Do a dry run with Threads Autopilot: list my accounts, learn my voice, plan 14 days, write the first post and print the scheduling plan without really scheduling.
```

You should see it name the mode, list the tools and arguments it would call, and stop at the plan with nothing written.
Before MindThread is connected, it should say there is no connection, not make up a list of accounts, and ask you to paste 10 to 30 of your own posts to start with voice learning. The scheduling step becomes a manual posting list.

To confirm the skill's tool snapshot matches MindThread's live server (no key needed):

```bash
git clone https://github.com/ppcvote/threads-autopilot.git
cd threads-autopilot
npm run check-live
```

## Update and remove

- Update: with npx, run `npx skills update threads-autopilot`. With the plugin, run `claude plugin update threads-autopilot@mindthread`. If you copied by hand, run `git pull` in the cloned folder, delete the old skill folder, then repeat the copy steps, including the `SKILL.en.md` line. Your voice profiles, calendars and reports live in `voice/`, `calendar/` and `reports/` in your working directory, not in the skill folder, so they are not touched.
- Remove: with npx, run `npx skills remove threads-autopilot`, adding `-g` for a global install. With the plugin, run `claude plugin uninstall threads-autopilot@mindthread`. If you copied by hand, delete `~/.claude/skills/threads-autopilot` (or `~/.codex/skills/threads-autopilot`). If you added the connection in Claude Code yourself, also run `claude mcp remove mindthread`. For a connection added in Cursor or Codex, delete the mindthread entry from its config file.
- Revoke access: revoke the key or the connection in Settings on mindthread.tw.

## Troubleshooting

- The AI cannot find MindThread tools: the connection is missing. In Claude Code type `/mcp` to see its state.
- `approval_required`: working as intended. That permission is set to ask. Open the link the AI gives you and confirm.
- `insufficient_scope`: that permission is set to deny. Change it under Settings, API keys. No new key is needed.
- `rate_limit_exceeded`: today's calls are used up. The message says when the limit resets. Free and trial keys have 50 calls a day.
- The check scripts do not run: make sure `node --version` is 18.17 or newer.
