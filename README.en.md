# Threads Autopilot by MindThread

Teach your AI to run Threads in your own voice, and have the posts really go out.
It uses Meta's official Threads API: schedule, close the laptop, and posts publish on time while auto-replies and cloud patrol run on a server around the clock.
No browser clicking on your behalf, no password, just the official authorization Meta offers to tools.

[繁體中文](README.md)　|　[Install](INSTALL.en.md)　|　[Examples](examples/)　|　[Dry-run log](demo/)

## What it does

A skill for Claude Code, Codex, Cursor, ChatGPT and Muse with six modes:

| Mode | You say | It does |
|---|---|---|
| 1 Voice | learn my voice | Reads your past posts and their results, then writes a voice profile: openings, length, topics, tone. It tells apart what you write from what people read |
| 2 Calendar | plan 14 days | 14 or 30 days, with topics and times weighted by your results, replanned after each weekly review |
| 3 Write | write the first one | Drafts in your voice under the Threads rules, offers 3 hooks first, then runs a check script |
| 4 Schedule | queue them | Posts wait in a review queue until you approve. Exact-time scheduling is available on request |
| 5 Engage | turn on patrol for pour-over coffee | One sentence to set up. Patrol drafts wait for your review by default, with a daily cap. Auto-replies on your own posts are sent without review once on |
| 6 Report | how was this week | This week against the four before it, best and weakest posts, three suggestions |

Modes 1 to 3 need no account. Modes 4 to 6 connect to [MindThread](https://mindthread.tw) (free plan available, 14-day trial on signup, no credit card).

## How it differs from browser automation

The other common approach has an AI drive the browser you are signed in to and click publish or reply for you. The two compared:

| | Browser automation | Threads Autopilot |
|---|---|---|
| How it posts | Drives your signed-in browser | Meta's official Threads API with OAuth, no password |
| Computer on? | Yes, with the browser open | No. The server publishes on schedule |
| Scheduling | Mostly posts only at the moment you ask | Exact-time scheduling, or a queue that follows your time slots |
| Replies around the clock | Not possible | Auto-reply and cloud patrol run on the server |
| Login or verification screen | The whole batch stops and waits | No browser screen involved. Meta can still restrict an account or ask it to verify. You are told when authorization is about to expire |
| Performance data | Screenshots or manual entry | Read back per post from the official API |
| Confirmation before posting | In the chat | In the chat, plus a server-side review queue you can approve from your phone |
| Content guardrails | Written in the prompt | Posts written or scheduled through the API are checked in code: length, banned phrases, number sources, with an option to block (replies are not covered) |
| Platform rules | Runs outside the official API. The account can be restricted, and the risk is yours | The front door Meta opened for tools |
| Cost | Free | Voice, calendar and drafting are free. Posting and replies need a MindThread account |

To be plain: accounts on the official API can still be restricted or asked to verify by Meta, and we make no zero-risk claim. Nobody can promise reach either. Meta itself says so.

## Install

One line installs the skill, for Claude Code, Codex and Cursor alike:

```bash
npx skills add ppcvote/threads-autopilot
```

It installs into the current project. Add `-g` to have it in every project. This step needs Node.js 22.20 or newer.
The main skill file is in Traditional Chinese and points English users to `SKILL.en.md`, which is installed next to it.

To really schedule and publish, connect MindThread as well. Skip it and voice, calendar and drafting still work. In Claude Code:

```bash
claude mcp add --transport http mindthread https://mindthread.tw/api/mcp
```

Then type `/mcp` in Claude Code to sign in with your MindThread account and say:

```
Learn my Threads voice, plan 14 days of content and show me the first three posts.
```

Claude Code can also install it as a plugin, which brings the skill and the MindThread connection together and replaces both steps above (Claude Code 2.1.275 or newer, sign in with `/mcp` afterwards):

```
/plugin install threads-autopilot --marketplace ppcvote/threads-autopilot
```

[INSTALL.en.md](INSTALL.en.md) covers connecting MindThread in Codex, Cursor, ChatGPT and Muse, and installing by hand without npx.

## See what it does first

- [examples/personal-brand](examples/personal-brand/): a personal brand. Voice profile, 14-day calendar, three sample posts and a dry run into the review queue.
- [examples/small-shop](examples/small-shop/): a small shop. The full flow with no MindThread account, ending in a manual posting checklist.
- [examples/professional-service](examples/professional-service/): a professional practice. Dry runs of exact-time scheduling, one-sentence patrol setup and auto-reply.
- [demo/](demo/): a terminal log of all six modes end to end. Every step prints the tool and arguments it would call. Nothing is posted.

The examples are in Traditional Chinese. Every person, shop, post and number in them is fictional.

## Safety

- Without your yes in the current turn, the AI writes nothing. Before scheduling it prints the plan: which tool, which arguments, which post on which day.
- The review queue is the default. You approve, then it posts.
- At most 3 posts per account per day by default, never more than 10. At least 60 minutes between posts. Patrol replies are reviewed first for the first 7 days.
- It touches only accounts you connected. It never asks for a password.
- Every key permission can be allow, ask or deny. With ask, the AI only receives a confirmation link to hand to you. It cannot approve for itself.
- Say "stop everything" and the key is disabled for good.

The source of every number is in [guardrails.md](skills/threads-autopilot/references/guardrails.md). The Threads rules are in [threads-rules.md](skills/threads-autopilot/references/threads-rules.md), with official statements, platform data and our own advice marked apart. Both files are in Traditional Chinese.

## Dry run

Say "dry run" and the AI only prints the plan and calls no tool that writes.
For a rehearsal that reaches the server, create a test key in MindThread (it starts with `mt_test_`): accounts and settings are real, top posts come back as sample data, writes are simulated and nothing reaches Threads.

## Tests

```bash
npm test            # scenario tests, no network and no key
npm run demo        # dry run of all six modes
npm run check-live  # compare the tool snapshot with MindThread's live tool list (network, no key)
```

Needs Node.js 18.17 or newer. No dependencies. Installing with `npx skills add` needs Node.js 22.20 or newer.

## Limits

- Threads only.
- Images and video must be public https URLs. Local files cannot be uploaded directly.
- The check script recognizes Arabic digits only.
- At most 50 posts are read back at a time.
- The ChatGPT and Muse versions have no local check scripts. The model checks the rules itself.
- The Muse setup is still in testing.
- The references and examples are written in Traditional Chinese. The skill answers in your language.

## License

MIT. See [LICENSE](LICENSE).
