# Install

[繁體中文](INSTALL.md)

There are two parts: install the skill (it teaches the AI what to do) and connect MindThread (it lets the AI really schedule and publish). With only the first part, voice learning, calendars and drafting already work.

You need Node.js 18.17 or newer (Claude Code and Codex use it to run the check scripts). There are no packages to install.

## Part one: install the skill

### Claude Code

macOS and Linux:

```bash
git clone https://github.com/ppcvote/threads-autopilot.git
mkdir -p ~/.claude/skills
cp -r threads-autopilot/threads-autopilot ~/.claude/skills/
cp ~/.claude/skills/threads-autopilot/SKILL.en.md ~/.claude/skills/threads-autopilot/SKILL.md
```

Windows PowerShell:

```powershell
git clone https://github.com/ppcvote/threads-autopilot.git
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
Copy-Item -Recurse ".\threads-autopilot\threads-autopilot" "$env:USERPROFILE\.claude\skills\threads-autopilot"
Copy-Item -Force "$env:USERPROFILE\.claude\skills\threads-autopilot\SKILL.en.md" "$env:USERPROFILE\.claude\skills\threads-autopilot\SKILL.md"
```

The last line swaps in the English edition of the skill. For one project only, copy the folder into that project's `.claude/skills/`.
Open a new Claude Code conversation and say "learn my Threads voice".

### Codex

macOS and Linux:

```bash
git clone https://github.com/ppcvote/threads-autopilot.git
mkdir -p ~/.codex/skills
cp -r threads-autopilot/threads-autopilot ~/.codex/skills/
cp ~/.codex/skills/threads-autopilot/SKILL.en.md ~/.codex/skills/threads-autopilot/SKILL.md
```

Windows PowerShell:

```powershell
git clone https://github.com/ppcvote/threads-autopilot.git
New-Item -ItemType Directory -Force "$env:USERPROFILE\.codex\skills" | Out-Null
Copy-Item -Recurse ".\threads-autopilot\threads-autopilot" "$env:USERPROFILE\.codex\skills\threads-autopilot"
Copy-Item -Force "$env:USERPROFILE\.codex\skills\threads-autopilot\SKILL.en.md" "$env:USERPROFILE\.codex\skills\threads-autopilot\SKILL.md"
```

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
| The AI may schedule, but asks before publishing now or sending replies | Standard | Posts scheduled 30 minutes or more ahead are not asked about |
| Ask me even for scheduling | Conservative | Every scheduling request sends you a confirmation link |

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
cd threads-autopilot
npm run check-live
```

## Update and remove

- Update: run `git pull` in the cloned folder, delete the old skill folder, then repeat the copy steps above, including the `SKILL.en.md` line. Your voice profiles, calendars and reports live in `voice/`, `calendar/` and `reports/` in your working directory, not in the skill folder, so they are not touched.
- Remove: delete `~/.claude/skills/threads-autopilot` (or `~/.codex/skills/threads-autopilot`), then run `claude mcp remove mindthread`.
- Revoke access: revoke the key or the connection in Settings on mindthread.tw.

## Troubleshooting

- The AI cannot find MindThread tools: the connection is missing. In Claude Code type `/mcp` to see its state.
- `approval_required`: working as intended. That permission is set to ask. Open the link the AI gives you and confirm.
- `insufficient_scope`: that permission is set to deny. Change it under Settings, API keys. No new key is needed.
- `rate_limit_exceeded`: today's calls are used up. The message says when the limit resets. Free and trial keys have 50 calls a day.
- The check scripts do not run: make sure `node --version` is 18.17 or newer.
