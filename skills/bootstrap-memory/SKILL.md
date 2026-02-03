---
name: bootstrap-memory
version: 1.0.0
description: Configures OpenClaw's semantic memory system to use OpenAI embeddings via Doppler-injected secrets.
---

# Bootstrap Memory 🧠

This skill configures the `memorySearch` capability in `openclaw.json` to enable vector search over your `MEMORY.md` and session history.

## Tools

### `configure_memory`
Patches the local `openclaw.json` configuration to enable embeddings.

**Requirements:**
- `OPENAI_API_KEY` must be available in the environment (e.g., via Doppler).

**Configuration Applied:**
```json
{
  "agents": {
    "defaults": {
      "memorySearch": {
        "enabled": true,
        "provider": "openai",
        "model": "text-embedding-3-small",
        "apiKey": "env:OPENAI_API_KEY"
      }
    }
  }
}
```

## Manual Setup
To apply this manually, run the provided script or edit your config:

```bash
node setup.js
```
