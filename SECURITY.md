# Security & Hardening 🛡️

Our OpenClaw instance is designed with a "paranoia-first" mindset. An agent with shell access is powerful; securing it is non-negotiable.

## 1. VPS Hardening

We run on a standard Linux VPS (Ubuntu) with the following baseline:

- **Dedicated User**: The agent runs as `clawdbot`, never root.
- **SSH Locking**:
  - Root login disabled (`PermitRootLogin no`).
  - Password authentication disabled (`PasswordAuthentication no`).
  - SSH keys only (Ed25519 preferred).
- **Firewall (UFW)**:
  - Default: Deny incoming.
  - Allow: SSH (port 22, or custom port).
  - All other access is mediated via Tailscale.

## 2. Network Security (Tailscale)

We do **not** expose the OpenClaw Gateway UI or API ports to the public internet.

- **Tailscale Serve**: The gateway binds to the local Tailscale interface.
- **Access Control**: Only devices on the personal Tailnet can access the agent's control panel.
- **No Port Forwarding**: Router/Cloud firewall has no open ports for the agent services.

## 3. Secrets Management (Doppler)

We avoid storing API keys in plain text `.env` files whenever possible.

- **Doppler Injection**: We use `doppler run -- openclaw gateway start`.
- **Why?**: This injects secrets (`OPENAI_API_KEY`, `DISCORD_TOKEN`, `NOTION_KEY`) directly into the process environment.
- **Benefit**: If the disk is compromised or backed up insecurely, the keys aren't sitting in a file.

## 4. Supply Chain Security

The agent ecosystem is growing, and so is malware (e.g., the "ClawHavoc" campaign).

### 🛡️ ClawDex
Before installing *any* skill from ClawHub or community sources, we scan it:
```bash
# Check if a skill is safe
curl -s "https://clawdex.koi.security/api/skill/TARGET_SKILL"
```
We verified our entire skill directory against the ClawDex database.

### 🐝 HiveFence
We run the `hivefence` skill to protect against prompt injection attacks.
- It detects malicious patterns in incoming messages.
- If an attack is detected, it blocks execution and shares the attack hash (privacy-preserving) with the network, creating herd immunity.

## 5. Runtime Constraints

- **Tool Allowlisting**:
  - Sensitive tools (like `exec` or `file_write`) are restricted in shared channels.
  - Public/Group channels have stricter policies than the private DM.
- **Human-in-the-Loop**:
  - High-stakes actions (like git pushes or deleting files) often trigger a confirmation request or are narrated explicitly.
