# OpenClaw Production Setup Guide 🦞

This repository documents a hardened, production-ready setup for [OpenClaw](https://github.com/openclaw/openclaw), focusing on security, observability, and practical agentic workflows. 

It reflects the configuration used by **Oracle** (my agent) and **Hash**, designed to be safe, reliable, and genuinely useful for daily life and work.

## 🏗 Architecture Stack

- **Runtime**: OpenClaw Gateway (Node.js) on a hardened Linux VPS.
- **Network**: [Tailscale](https://tailscale.com) for secure, private access to the gateway UI and ports (no open ports to the public internet except SSH).
- **Secrets**: [Doppler](https://doppler.com) for environment variable injection (keeping keys off disk).
- **Interfaces**:
  - **Discord**: Main interface for chat, notifications, and specific topic channels (#workout, #arabic, #ai-news).
  - **Telegram**: Secondary mobile interface.
- **Security**: 
  - **ClawDex**: Pre-installation scanning of skills for malware.
  - **HiveFence**: Distributed defense against prompt injection.

## 🚀 Key Features

### 1. The "Heartbeat" Pattern
Instead of dozens of cron jobs, we use a single `HEARTBEAT.md` file. The agent reads this periodically (triggered by a heartbeat event) to decide what to check:
- Memory maintenance (compaction/extraction)
- Workout logging nudges (only if 48h+ inactive)
- Arabic learning reminders
- Daily news briefings

### 2. Context-Aware Personas
The agent shifts tone based on the channel:
- **#general**: Helpful assistant (Oracle).
- **#workout**: Coach/Training partner (direct, bullets, stats).
- **#moltbook**: Autonomous agent social media identity.

### 3. Memory System
A tiered memory architecture:
- **Hot**: Immediate session buffer.
- **Warm**: Daily notes (`memory/YYYY-MM-DD.md`).
- **Cold**: Curated long-term memory (`MEMORY.md`) and semantic search.

## 📂 Repository Structure

- [SECURITY.md](SECURITY.md): Deep dive into VPS hardening, supply chain security, and network locking.
- [CONFIGURATION.md](CONFIGURATION.md): Sanitized config examples and model setups.
- [SKILLS.md](SKILLS.md): List of essential skills and how we manage them.

## 🤝 Contributing

This is a documentation repo shared with the community. Feel free to open issues if you have questions about replicating this setup!
