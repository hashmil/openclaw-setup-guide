# HEARTBEAT.md

## Purpose
Periodic check-ins for memory maintenance and routine tasks.

## Rules
- **Priority**: Memory maintenance always runs first.
- **Context**: Reads directly from `memory-system/` structure.

---

## 0) MEMORY SYSTEM LOOP (every heartbeat) ⚡ PRIORITY

**Run this FIRST, every heartbeat.**

### Layer 0: Session Buffer (Super Hot Recall) 🔥
**Preserves immediate context**
- Auto-save last 10 exchanges to `memory-system/session/hot-recall.json`.

### Layer 1: Daily Flush
- Context getting full? → Flush to `memory-system/daily/YYYY-MM-DD.md`.

### Layer 2: Fact Extraction (every heartbeat)
- Run: `cd memory-system/scripts && node extract.mjs --sessions-only --days=1`
- Auto-categorizes facts from recent sessions into entities.

### Layer 2.5: Session Summary (pre-compaction)
- Run: `cd memory-system/scripts && node session-summary.mjs --hours=1`
- Extracts key events (decisions, config changes) to daily notes.

### Layer 3: Weekly Synthesis (Sundays)
- If Sunday: `cd memory-system/scripts && node synthesize.mjs`
- Applies memory decay (Hot -> Warm -> Cold).

---

## State tracking
```json
{
  "memorySystem": {
    "lastCheckpoint": null,
    "lastExtraction": null,
    "lastSynthesis": null
  }
}
```
