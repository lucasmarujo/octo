<p align="center">
  <img src="docs/images/banner.webp" alt="Octo, the Agentic Development Environment" width="720">
</p>

<p align="center">
  <b>Every AI coding agent, in every project, in one window.</b><br>
  Run Claude Code, Codex, Cursor and eight more side by side, see who needs you,<br>
  and let Octo orchestrate the rest. From your desktop, your phone or a server.
</p>

<p align="center">
  <a href="https://github.com/lucasmarujo/octo/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/lucasmarujo/octo/ci.yml?branch=main&style=flat-square&label=CI"></a>
  <a href="https://github.com/lucasmarujo/octo/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/lucasmarujo/octo?style=flat-square&label=release&color=0FA892"></a>
  <img alt="Windows, Linux and macOS" src="https://img.shields.io/badge/Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-141718?style=flat-square">
  <img alt="Rust 1.88+" src="https://img.shields.io/badge/Rust-1.88%2B-141718?style=flat-square&logo=rust">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-141718?style=flat-square"></a>
</p>

<p align="center">
  <a href="#download">Download</a> ·
  <a href="#what-it-does">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#supported-agents">Agents</a> ·
  <a href="#command-line-and-servers">CLI</a> ·
  <a href="docs/reference.md">Reference</a> ·
  <a href="https://octo.marujo.dev">Website</a>
</p>

<p align="center">
  <b>English</b> · <a href="README.pt-BR.md">Português (Brasil)</a>
</p>

<p align="center">
  <img src="docs/images/board.webp" alt="The Octo board: agents in columns by state (needs you, working, done, idle), with their project, branch, subagents and changes">
</p>

## Download

Free and open source. Octo runs on the plans and API keys you already have. Get it from the
[latest release](https://github.com/lucasmarujo/octo/releases/latest):

| System | Download |
| --- | --- |
| Windows 10 and 11 x64 (installer) | `Octo-setup.exe` |
| Windows 10 and 11 x64 (no install) | `Octo.exe` |
| macOS 11+ (Apple Silicon and Intel) | `Octo-macos.zip` |
| Linux x64 (WebKitGTK 4.1) | `Octo-linux-x86_64` |

`Octo-setup.exe` installs Octo for your user in `%LOCALAPPDATA%\Programs\Octo`, without admin rights, with a
Start menu shortcut; running it again upgrades Octo in place, even while it's open, and Settings › Apps
uninstalls it. Neither file is code signed yet (see [Code signing policy](#code-signing-policy)), so SmartScreen
may show "Windows protected your PC": click **More info** › **Run anyway**. On macOS, unzip the file and drag
Octo to Applications: it's signed with a Developer ID and notarized by Apple, so it opens like any other app.

Every release has a `SHA256SUMS` to check what you downloaded (`sha256sum --check SHA256SUMS`, or `Get-FileHash` on
Windows).

**On your phone:** [App Store](https://apps.apple.com/us/app/octo-ai-agents/id6832724791) ·
[Google Play](https://play.google.com/store/apps/details?id=dev.marujo.octo) (in testing), or the web app that opens
from the QR code. **On a Linux server:** see [Command line and servers](#command-line-and-servers).

### First steps

1. Have at least one agent installed and signed in (`claude`, `codex`, `cursor-agent`…). Octo finds it on your `PATH`.
2. Open Octo, pick the project folder (`ctrl L`) and who runs the task (`tab`).
3. Write the task and press `enter`. The agent starts already working on it.
4. When an agent needs you, Octo chimes. `alt N` opens the one that has waited the longest.

You can close Octo whenever you want: the agents keep running, and Octo reconnects to them when it opens again.
`F1` shows every shortcut.

## What it does

### Run many agents without losing track

- **Board, list and grid.** See every agent by state, by project, or all the terminals at once. Filter, sort and
  save the result as a view.
- **Exact status.** Hooks, plugins and each agent's own protocol say when it is working, waiting or done.
  Reading the screen is only the fallback.
- **One worktree per agent.** Each agent gets its own git branch. Review the diff, merge it or open a pull request.
- **Races.** `/race` gives the same task to 2 to 4 agents; compare the changes and the tests, then keep the best.
- **Queue, handoff and profiles.** Queue messages for a busy agent, continue a task in another agent when a plan runs
  out, and save the model, effort and instructions you use most.
- **Nothing gets lost.** After a reboot, `ctrl R` resumes the interrupted conversations. Deleted agents stay in the
  trash for 7 days.

### Let Octo orchestrate

Octo is also an agent that runs the others. Ask for something in the chat, and it starts agents, follows them and
answers their questions. You choose how far it goes:

| Mode | What Octo does |
| --- | --- |
| **Observe** | Answers nothing. Every question comes to you, with what it would have said |
| **Moderate** | Answers what your rules and the task settle. Anything open or irreversible waits for you |
| **Bypass** | Decides and allows everything, with no limits |

It thinks with an agent you already have, with a second one as backup, and your rules live in an `OCTO.md` file.

<p align="center">
  <img src="docs/images/chat.webp" alt="The orchestrator chat: Octo answered one agent and left an irreversible migration waiting for approval">
</p>

### Put bots to work

A bot is an agent with memory that works on its own: on a schedule, by hand, from a webhook or from Telegram.

- Start from one of 15 templates, or describe the bot in one sentence and review the draft.
- Choose if it asks before acting, and set how much it can spend per day.
- Group bots in one chat and hand work over with `@`.
- **Connectors** give bots the tools of GitHub, Linear, Sentry, Notion, X and other apps (40 in the catalog), or of any
  MCP server. Secrets stay in the system keychain, or in an encrypted file where there is none.

<p align="center">
  <img src="docs/images/bots.webp" alt="The Bots page: each bot with its schedule, next run, last result and daily spend cap">
</p>

### Know what it costs

Plan usage sits in the sidebar, with a countdown to the reset. The **Spend** page values your tokens at API prices, by
day, model, project, agent and device.

<p align="center">
  <img src="docs/images/spend.webp" alt="The Spend page: cost per day and by model, agent, project and device">
</p>

### Leave the desk

Press `ctrl P` and scan the QR code. Your phone follows every agent, answers questions, starts tasks, reviews changes
and merges, end-to-end encrypted. Octo can also drive your **other computers** by link and your **Linux servers** over
SSH, all from the same window.

<p align="center">
  <img src="site-next/assets/mobile/overview.webp" alt="The phone app: every agent, with the one that needs you on top" width="240">
  <img src="site-next/assets/mobile/chat.webp" alt="The phone app: an agent as a chat" width="240">
  <img src="site-next/assets/mobile/permission.webp" alt="The phone app: allowing an action an agent asked for" width="240">
</p>

**Also in the box:** a status island at the top of the screen (Windows and macOS), local voice dictation
(Cohere Transcribe 2 Nano) that shows on the island, search
across everything the agents said, themes, and English and Portuguese.

<sub>The desktop screens show the real interface with sample data.</sub>

## Architecture

Every way in reaches the same Rust core. Each agent runs in its own `holder` process, apart from the window, so
closing, crashing or updating Octo stops no one.

```mermaid
flowchart TB
    subgraph clients["You"]
        direction LR
        desktop["Desktop app<br/>Tauri"]
        phone["Phone<br/>iOS · Android · web"]
        cli["octo CLI<br/>--json"]
        outside["Telegram<br/>webhooks"]
    end

    subgraph tunnel["Way in from outside"]
        direction LR
        net["Cloudflare tunnel<br/>or Tailscale"]
        relay["octo-relay<br/>fixed address"]
    end

    subgraph core["Octo core · Rust"]
        hub["Hub<br/>state and alerts"]
        orchestrator["Orchestrator<br/>observe · moderate · bypass"]
        bots["Bots<br/>schedules and memory"]
        connectors["Connectors<br/>MCP apps"]
        data[("Local data<br/>sessions · spend · trash")]
    end

    subgraph holders["One holder process per agent · survives the window"]
        direction LR
        h1["holder<br/>Claude Code"]
        h2["holder<br/>Codex"]
        h3["holder<br/>Cursor, OpenCode,<br/>terminal…"]
    end

    remote["Other computers<br/>and Linux servers"]
    repo[("Your repositories<br/>one git worktree per agent")]

    desktop --> hub
    cli --> hub
    phone -- "AES-256-GCM" --> net
    phone -. "finds the tunnel" .-> relay
    relay -- "points to" --> net
    outside -- "Telegram" --> hub
    outside -- "webhooks" --> relay
    net --> hub
    hub <--> orchestrator
    hub <--> bots
    bots --> connectors
    hub --> data
    hub <-- "encrypted link · SSH" --> remote
    hub --> h1 & h3
    hub -- "127.0.0.1 + token" --> h2
    h1 & h2 & h3 --> repo

    classDef client fill:#2563eb,stroke:#93c5fd,color:#ffffff
    classDef way fill:#c2410c,stroke:#fdba74,color:#ffffff
    classDef engine fill:#35fddc,stroke:#0b6b60,color:#04201c
    classDef hold fill:#be185d,stroke:#f9a8d4,color:#ffffff
    classDef store fill:#facc15,stroke:#a16207,color:#1c1917
    class desktop,phone,cli,outside client
    class net,relay,remote way
    class hub,orchestrator,bots,connectors engine
    class h1,h2,h3 hold
    class data,repo store
    style clients fill:#2563eb22,stroke:#2563eb
    style tunnel fill:#c2410c22,stroke:#c2410c
    style core fill:#0fa89222,stroke:#0fa892
    style holders fill:#be185d22,stroke:#be185d
```

| Folder | What lives there |
| --- | --- |
| [`src/`](src) | The core and the CLI: hub, holders, orchestrator, bots, connectors, spend and the web app |
| [`desktop/`](desktop) | The desktop app: Tauri in Rust, with an interface in plain JavaScript |
| [`mobile/`](mobile) | The iOS and Android app, in React Native with Expo |
| [`relay/`](relay) | The service that gives each computer a fixed address. It passes webhook calls on, never what the phone and the computer say |
| [`site-next/`](site-next) | The website, [octo.marujo.dev](https://octo.marujo.dev) |

## Supported agents

| `who` | Agent | Program | Exact status | Usage in overview | Resume after reboot |
| --- | --- | --- | --- | --- | --- |
| `claude` | Claude Code | `claude` | hooks (`--settings`) | 5h and weekly | `--resume <id>` |
| `codex` | Codex | `codex` | `notify` | 5h and weekly | `codex resume <id>` |
| `kilo` | Kilo CLI | `kilo` | event plugin | balance (`funds`) and Kilo Pass | `--session <id>` |
| `opencode` | OpenCode | `opencode` | event plugin | OpenCode Go (5h and weekly) | `--session <id>` |
| `agy` | Antigravity CLI (successor to Gemini CLI) | `agy` | OSC 7501 | 5h and weekly | `--conversation=<id>` |
| `grok` | Grok Build | `grok` | window title | weekly or monthly | `--resume=<id>` |
| `qwen` | Qwen Code | `qwen` | hooks (system defaults) | no usage API | `--resume <id>` |
| `kimi` | Kimi Code | `kimi` | screen | 5h, weekly or monthly | `--session <id>` |
| `pi` | Pi | `pi` | OSC 7501 | no usage API | `--session-id <id>` |
| `cursor` | Cursor CLI | `cursor-agent` | screen and window title | no usage API | `--resume <id>` |
| `kiro` | Kiro CLI | `kiro-cli` | screen | no usage API | `chat --resume` (latest chat of the folder) |
| `terminal` | PowerShell, bash… | `shell` | output activity | — | reruns the command |

Octo doesn't change the config files of your agents. How each one is launched, read and resumed is in
[Agent integrations](docs/reference.md#agent-integrations).

## Command line and servers

What the app does, the `octo` command does too, with `--json` for scripts. On a Linux server, one line installs it and
keeps Octo running 24/7:

```sh
curl -fsSL https://octo.marujo.dev/install.sh | sh
```

```sh
octo new -k claude -C ~/dev/api --worktree "fix the login redirect"
octo ls --json
octo wait 3                                   # until it finishes or needs you
octo race "claude,codex fix the flaky test"   # same task, two agents
octo spend --days 7
octo pwa                                      # QR code for the phone
octo --device vps-1 state                     # the same commands on another Octo
```

The Windows and macOS downloads bring only the app. To have the CLI there, build it from source with Rust 1.88+; it
installs as `orkai`, the old name of the project, and takes the same commands:

```sh
git clone https://github.com/lucasmarujo/octo.git
cd octo
cargo install --path .
```

With `octo mcp`, an agent can start and lead other agents. See
[Command line](docs/reference.md#command-line), [Run Octo on a server](docs/reference.md#run-octo-on-a-server) and
[Agents that start agents](docs/reference.md#agents-that-start-agents-octo-mcp).

## Security

- Agents listen only on `127.0.0.1`, on a random port, behind a 256-bit token each.
- The phone and the computer talk with AES-256-GCM. The key travels in the QR code and never reaches the tunnel.
- Login tokens are read in memory and go only to the service that issued them.
- No account and no telemetry.

The details are in [Security](docs/reference.md#security-1) and
[How the phone reaches the computer](docs/reference.md#how-the-phone-reaches-the-computer).

## Code signing policy

`Octo.exe` and `Octo-setup.exe` are not code signed yet. Until they are, Windows SmartScreen may warn about
them when they're downloaded with a browser: click **More info** › **Run anyway**.

Signing will go through [SignPath](https://about.signpath.io) once the [SignPath Foundation](https://signpath.org)
accepts the project: only builds of this repository will be signed, and every signing request will be approved
by hand.

- Committers and reviewers: [Lucas Marujo](https://github.com/lucasmarujo)
- Approvers: [Lucas Marujo](https://github.com/lucasmarujo)

`Octo.app`, in `Octo-macos.zip` for Apple Silicon and Intel, is signed with a Developer ID
Application certificate (team `8VRVBA2X7C`), with the hardened runtime, and notarized by Apple, with the ticket
stapled to the app. Only CI signs it, from builds of this repository; `codesign -dv /Applications/Octo.app`
shows the team.

**Privacy.** Octo has no telemetry and sends nothing about you or your projects; the full policy is
at [octo.marujo.dev/privacy](https://octo.marujo.dev/privacy/). It only uses the network for:

- updates: each time it opens, it reads the `manifest.json` of this repository's newest version release on
  GitHub and downloads the new version when there is one (`ORKAI_NO_UPDATE=1` turns it off, see
  [Auto-update](docs/reference.md#auto-update)); the Octo from the Microsoft Store never does this, since the Store installs
  its updates;
- agent versions: each time its window opens, Octo reads the public version number of each installed agent
  from its maker (`downloads.claude.ai`, `registry.npmjs.org`, `x.ai`, `code.kimi.com`, `pi.dev`, `cursor.com` and the
  Antigravity update server) to offer an update;
- plan usage: each agent's login token goes only to the service that issued it (see Security, above);
- the Octo PWA, only after you turn it on: the Cloudflare quick tunnel, with `cloudflared` downloaded from
  Cloudflare's GitHub release, a query to `cloudflare-dns.com` that waits for the tunnel's address to
  exist before showing the QR code, and `octo-relay.marujo.dev`, which is told the tunnel's address so the
  fixed address of this computer points to it; or `tailscale serve`;
- the Windows Terminal profile, whose icon Windows Terminal loads from `https://octo.marujo.dev/orkai.ico`.

## Development

```sh
cargo test        # unit + e2e with a real PTY (holder and the TUI itself)
cargo clippy --all-targets -- -D warnings
cargo fmt --check
```

CI runs all three on Windows, Linux and macOS on every push to `main` and on every pull request. A push to
`main` that raises the `version` in `Cargo.toml` and passes becomes the
[`v<version>`](https://github.com/lucasmarujo/octo/releases/latest) release; other pushes publish nothing.
The Windows installer is built from [`installer/octo.iss`](installer/octo.iss) (see
[`installer/README.md`](installer/README.md)).

## License

[MIT](LICENSE).

---

<p align="center">
  <img src="docs/images/banner.webp" alt="Octo" width="240"><br>
  <sub><a href="https://github.com/lucasmarujo/octo/issues">Report an issue</a> · <a href="https://github.com/lucasmarujo/octo/releases/latest">Download the latest version</a></sub>
</p>

