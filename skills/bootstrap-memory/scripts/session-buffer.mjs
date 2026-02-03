#!/usr/bin/env node
/**
 * Session Buffer - Super Hot Working Memory
 * Lightweight context preservation across compactions
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';

const BUFFER_DIR = join(process.env.HOME, 'clawd', 'memory-system', 'session');
const BUFFER_FILE = join(BUFFER_DIR, 'buffer.md');
const HOT_RECALL_FILE = join(BUFFER_DIR, 'hot-recall.json');
const MAX_BUFFER_LINES = 50;  // ~500-800 tokens
const MAX_HOT_RECALL_ITEMS = 10;

async function ensureDir() {
  if (!existsSync(BUFFER_DIR)) {
    await mkdir(BUFFER_DIR, { recursive: true });
  }
}

/**
 * Append to session buffer - call after every significant exchange
 */
export async function appendToBuffer(exchange) {
  await ensureDir();
  
  const timestamp = new Date().toISOString();
  const entry = `## ${timestamp}\n\n**User:** ${exchange.user}\n\n**Assistant:** ${exchange.assistant}\n\n---\n\n`;
  
  let content = '';
  if (existsSync(BUFFER_FILE)) {
    content = await readFile(BUFFER_FILE, 'utf-8');
  }
  
  // Prepend new entry, trim to max lines
  const lines = (entry + content).split('\n');
  const trimmed = lines.slice(0, MAX_BUFFER_LINES * 2).join('\n');
  
  await writeFile(BUFFER_FILE, trimmed);
  
  // Also update hot recall
  await updateHotRecall(exchange);
}

/**
 * Super hot recall - most recent N exchanges, always accessible
 */
async function updateHotRecall(exchange) {
  let hotRecall = { items: [], lastCompaction: null };
  
  if (existsSync(HOT_RECALL_FILE)) {
    hotRecall = JSON.parse(await readFile(HOT_RECALL_FILE, 'utf-8'));
  }
  
  hotRecall.items.unshift({
    timestamp: new Date().toISOString(),
    user: exchange.user.slice(0, 200),  // Truncate for size
    assistant: exchange.assistant.slice(0, 400),
    critical: exchange.critical || false
  });
  
  // Keep only most recent
  hotRecall.items = hotRecall.items.slice(0, MAX_HOT_RECALL_ITEMS);
  
  await writeFile(HOT_RECALL_FILE, JSON.stringify(hotRecall, null, 2));
}

/**
 * Mark current context as critical (user-triggered checkpoint)
 */
export async function markCritical(note) {
  let hotRecall = { items: [], lastCompaction: null };
  
  if (existsSync(HOT_RECALL_FILE)) {
    hotRecall = JSON.parse(await readFile(HOT_RECALL_FILE, 'utf-8'));
  }
  
  if (hotRecall.items.length > 0) {
    hotRecall.items[0].critical = true;
    hotRecall.items[0].criticalNote = note;
  }
  
  await writeFile(HOT_RECALL_FILE, JSON.stringify(hotRecall, null, 2));
  
  // Also write to daily as checkpoint
  const daily = `# Checkpoint: ${new Date().toISOString()}\n\n**Note:** ${note}\n\n**Context preserved in hot-recall**\n\n---\n\n`;
  await writeFile(join(BUFFER_DIR, 'checkpoints.md'), daily, { flag: 'a' });
}

/**
 * Load buffer back into context - call immediately post-compaction
 */
export async function loadBuffer() {
  await ensureDir();
  
  const result = {
    buffer: null,
    hotRecall: null,
    recentDaily: null
  };
  
  // Load session buffer
  if (existsSync(BUFFER_FILE)) {
    result.buffer = await readFile(BUFFER_FILE, 'utf-8');
  }
  
  // Load super hot recall
  if (existsSync(HOT_RECALL_FILE)) {
    result.hotRecall = JSON.parse(await readFile(HOT_RECALL_FILE, 'utf-8'));
  }
  
  return result;
}

/**
 * Pre-compaction save - call when compaction is about to happen
 */
export async function preCompactionSave() {
  let hotRecall = { items: [], lastCompaction: new Date().toISOString() };
  
  if (existsSync(HOT_RECALL_FILE)) {
    const existing = JSON.parse(await readFile(HOT_RECALL_FILE, 'utf-8'));
    hotRecall.items = existing.items;
  }
  
  hotRecall.lastCompaction = new Date().toISOString();
  hotRecall.preCompactionNote = "Context saved just before compaction";
  
  await writeFile(HOT_RECALL_FILE, JSON.stringify(hotRecall, null, 2));
  
  return hotRecall.lastCompaction;
}

// CLI
const command = process.argv[2];

if (command === 'save') {
  const user = process.argv[3] || '';
  const assistant = process.argv[4] || '';
  appendToBuffer({ user, assistant }).then(() => console.log('Saved to buffer'));
} else if (command === 'load') {
  loadBuffer().then(data => console.log(JSON.stringify(data, null, 2)));
} else if (command === 'critical') {
  const note = process.argv.slice(3).join(' ');
  markCritical(note).then(() => console.log('Marked as critical'));
} else if (command === 'pre-compact') {
  preCompactionSave().then(ts => console.log(`Pre-compaction saved: ${ts}`));
}
