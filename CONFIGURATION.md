# Configuration Guide ⚙️

## Gateway Configuration (`openclaw.json`)

Our config is structured to separate auth, models, and channel policies.

### Models
We use a "primary + fallback" strategy to balance intelligence and cost/speed.

- **Primary**: `google-gemini-cli/gemini-3-pro-preview` (High reasoning, large context)
- **Coding**: `kimi-code/kimi-for-coding` (Specialized dev tasks)
- **Heartbeat/Fast**: `zai/glm-4.7` (Low cost, good for routine checks)

```json
"agents": {
  "defaults": {
    "model": {
      "primary": "google-gemini-cli/gemini-3-pro-preview",
      "fallbacks": [
        "anthropic/claude-3-5-sonnet",
        "openai/gpt-4o"
      ]
    }
  }
}
```

### Discord Integration

We map specific channels to specific behaviors or tool permissions.

```json
"channels": {
  "discord": {
    "enabled": true,
    "groupPolicy": "allowlist",
    "guilds": {
      "YOUR_GUILD_ID": {
        "channels": {
          "WORKOUT_CHANNEL_ID": {
            "systemPrompt": "You are a fitness coach. Be direct. No fluff."
          },
          "GENERAL_CHANNEL_ID": {
            "tools": { "allow": ["web_search", "memory_get"] } // Safer subset
          }
        }
      }
    }
  }
}
```

## Tooling & Skills

We manage skills declaratively where possible.

### Essential Skills
- **Core**: `web_search`, `browser`, `memory`
- **Dev**: `github`, `wrangler` (Cloudflare), `coding-agent`
- **Life**: `google-calendar`, `todoist` (via MCP or native skills)
- **Custom**: 
  - `cc-workout`: Custom repo for fitness logging.
  - `arabic-coach`: Specialized language learning logic.

## Memory Configuration

We enable experimental session memory and vector search.

```json
"memorySearch": {
  "enabled": true,
  "provider": "openai",
  "model": "text-embedding-3-small"
}
```
This allows the agent to recall facts from `MEMORY.md` and past sessions semantically.
