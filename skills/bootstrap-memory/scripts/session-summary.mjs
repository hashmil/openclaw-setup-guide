#!/usr/bin/env node
/**
 * Session Summary Script - Pre-compaction memory dump
 * Summarizes current session's key events to daily notes
 * Run this before compaction to preserve important context
 */

import { readFile, writeFile, readdir, stat } from 'fs/promises';
import { existsSync } from 'fs';
import { join, basename } from 'path';

const MEMORY_DIR = join(process.env.HOME, 'clawd', 'memory-system');
const STATE_FILE = join(MEMORY_DIR, 'session-summary-state.json');

// High-value patterns to capture
const CAPTURE_PATTERNS = {
  imageGeneration: {
    pattern: /\b(generated|created|rendered)\s+(an?\s+)?(image|picture|photo|avatar|selfie|profile)/i,
    label: '🖼️ Image generated'
  },
  configChange: {
    pattern: /\b(configured|changed|updated|switched|set)\s+(the\s+)?(model|config|setting|provider|to)\b/i,
    label: '⚙️ Config changed'
  },
  projectWork: {
    pattern: /\b(working on|building|implementing|created|built|deployed|launched|shipped)\b/i,
    label: '🔨 Project work'
  },
  decisionMade: {
    pattern: /\b(decided|chose|picked|selected|going with|using|switched to)\b/i,
    label: '✅ Decision'
  },
  problemSolved: {
    pattern: /\b(fixed|solved|resolved|figured out|got it working|issue was|the problem)\b/i,
    label: '🐛 Problem solved'
  },
  learned: {
    pattern: /\b(learned|discovered|realized|found out|turns out|apparently)\b/i,
    label: '💡 Learned'
  },
  bookActivity: {
    pattern: /\b(reading|finished|started|book|kindle|chapter|page)\b/i,
    label: '📚 Book activity'
  },
  workoutActivity: {
    pattern: /\b(workout|exercise|training|rdl|press|squat|row|curl|sets|reps|kg)\b/i,
    label: '🏋️ Workout'
  },
  reminder: {
    pattern: /\b(remind|reminder|schedule|cron|later|tomorrow|next week)\b/i,
    label: '⏰ Reminder set'
  },
  memoryEvent: {
    pattern: /\b(memory|remember|recall|stored|saved|logged)\b/i,
    label: '🧠 Memory event'
  }
};

// Noise to filter out
const NOISE_PATTERNS = [
  /HEARTBEAT_OK/i,
  /NO_REPLY/i,
  /^\s*$/,
  /^ok$/i,
  /^yes$/i,
  /^no$/i,
  /^thanks$/i,
  /\[message_id:/i,
  /\[from:/i,
  /^System:/,
  /^Command still running/,
  /Process exited/,
  /tool.*result/i,
];

function isNoise(text) {
  for (const pattern of NOISE_PATTERNS) {
    if (pattern.test(text)) return true;
  }
  return text.length < 20;
}

function cleanMessageText(text) {
  return text
    .replace(/\[Discord Guild[^\]]*\]/g, '')
    .replace(/\[Telegram[^\]]*\]/g, '')
    .replace(/\[from:[^\]]*\]/g, '')
    .replace(/\[message_id:[^\]]*\]/g, '')
    .replace(/\[System:[^\]]*\]/g, '')
    .replace(/```[\s\S]*?```/g, '[code block]')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 200);
}

function categorizeMessage(text) {
  for (const [key, config] of Object.entries(CAPTURE_PATTERNS)) {
    if (config.pattern.test(text)) {
      return { category: key, label: config.label };
    }
  }
  return null;
}

async function loadState() {
  if (!existsSync(STATE_FILE)) {
    return { lastSummaryTime: null, summarizedSessions: {} };
  }
  return JSON.parse(await readFile(STATE_FILE, 'utf-8'));
}

async function saveState(state) {
  state.lastSummaryTime = new Date().toISOString();
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2));
}

async function findSessionsDir() {
  // Try to find the most recently modified sessions directory
  const agentsDir = join(process.env.HOME, '.openclaw', 'agents');
  
  if (!existsSync(agentsDir)) return null;
  
  const agents = await readdir(agentsDir);
  let newestDir = null;
  let newestTime = 0;
  
  for (const agent of agents) {
    const sessionsDir = join(agentsDir, agent, 'sessions');
    if (existsSync(sessionsDir)) {
      const stats = await stat(sessionsDir);
      if (stats.mtimeMs > newestTime) {
        newestTime = stats.mtimeMs;
        newestDir = sessionsDir;
      }
    }
  }
  
  return newestDir;
}

async function findRecentSessions(maxAgeHours = 24) {
  const sessionsDir = await findSessionsDir();
  if (!sessionsDir) {
    console.error("Could not find any active sessions directory.");
    return [];
  }
  
  const files = await readdir(sessionsDir);
  const jsonlFiles = files.filter(f => f.endsWith('.jsonl'));
  
  const cutoff = Date.now() - (maxAgeHours * 60 * 60 * 1000);
  const recent = [];
  
  for (const file of jsonlFiles) {
    const filePath = join(sessionsDir, file);
    const stats = await stat(filePath);
    if (stats.mtimeMs > cutoff) {
      recent.push({
        path: filePath,
        id: basename(file, '.jsonl'),
        mtime: stats.mtime
      });
    }
  }
  
  return recent.sort((a, b) => b.mtime - a.mtime);
}

async function extractKeyEventsFromSession(sessionPath) {
  const content = await readFile(sessionPath, 'utf-8');
  const lines = content.split('\n').filter(l => l.trim());
  
  const events = [];
  const seenTexts = new Set();
  
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      
      if (obj.type !== 'message') continue;
      if (!obj.message?.content) continue;
      
      const role = obj.message.role;
      if (role !== 'user' && role !== 'assistant') continue;
      
      // Extract text content
      let textContent = '';
      for (const block of obj.message.content) {
        if (block.type === 'text') {
          textContent += block.text + ' ';
        }
      }
      
      const cleaned = cleanMessageText(textContent);
      if (isNoise(cleaned)) continue;
      
      // Categorize the message
      const cat = categorizeMessage(cleaned);
      if (!cat) continue;
      
      // Deduplicate
      const key = cleaned.substring(0, 50).toLowerCase();
      if (seenTexts.has(key)) continue;
      seenTexts.add(key);
      
      events.push({
        text: cleaned,
        category: cat.category,
        label: cat.label,
        role,
        timestamp: obj.timestamp || obj.message?.timestamp
      });
    } catch (e) {
      continue;
    }
  }
  
  return events;
}

function formatEventsForDaily(events, sessionId) {
  if (events.length === 0) return '';
  
  const byCategory = {};
  for (const event of events) {
    if (!byCategory[event.label]) byCategory[event.label] = [];
    byCategory[event.label].push(event);
  }
  
  let output = `\n## Session Summary (${sessionId.substring(0, 8)})\n\n`;
  
  for (const [label, items] of Object.entries(byCategory)) {
    output += `### ${label}\n`;
    for (const item of items.slice(0, 5)) { // Max 5 per category
      const roleIcon = item.role === 'user' ? '👤' : '🤖';
      output += `- ${roleIcon} ${item.text}\n`;
    }
    output += '\n';
  }
  
  return output;
}

async function appendToDaily(content) {
  const today = new Date().toISOString().split('T')[0];
  const dailyPath = join(MEMORY_DIR, 'daily', `${today}.md`);
  
  // Ensure daily dir exists
  const dailyDir = join(MEMORY_DIR, 'daily');
  if (!existsSync(dailyDir)) {
    await import('fs/promises').then(fs => fs.mkdir(dailyDir, { recursive: true }));
  }
  
  let existing = '';
  if (existsSync(dailyPath)) {
    existing = await readFile(dailyPath, 'utf-8');
  } else {
    existing = `# Daily Notes - ${today}\n\n`;
  }
  
  // Avoid duplicate summaries
  if (existing.includes('## Session Summary')) {
    // Append to existing summaries section
    await writeFile(dailyPath, existing + content);
  } else {
    await writeFile(dailyPath, existing + content);
  }
  
  return dailyPath;
}

async function main() {
  const args = process.argv.slice(2);
  const maxHours = parseInt(args.find(a => a.startsWith('--hours='))?.split('=')[1] || '24');
  const dryRun = args.includes('--dry-run');
  const verbose = args.includes('--verbose');
  
  console.log('=== Session Summary Generator ===\n');
  
  const state = await loadState();
  const sessions = await findRecentSessions(maxHours);
  
  console.log(`Found ${sessions.length} sessions from last ${maxHours}h\n`);
  
  let totalEvents = 0;
  let summaryContent = '';
  
  for (const session of sessions) {
    // Skip if already summarized (and not modified)
    const prevState = state.summarizedSessions[session.id];
    if (prevState?.mtime === session.mtime.toISOString()) {
      if (verbose) console.log(`  Skipping ${session.id} (unchanged)`);
      continue;
    }
    
    const events = await extractKeyEventsFromSession(session.path);
    
    if (events.length > 0) {
      console.log(`  ${session.id}: ${events.length} key events`);
      
      if (verbose) {
        for (const e of events.slice(0, 3)) {
          console.log(`    - [${e.label}] ${e.text.substring(0, 60)}...`);
        }
      }
      
      summaryContent += formatEventsForDaily(events, session.id);
      totalEvents += events.length;
    }
    
    // Update state
    state.summarizedSessions[session.id] = {
      mtime: session.mtime.toISOString(),
      eventCount: events.length,
      summarizedAt: new Date().toISOString()
    };
  }
  
  if (totalEvents > 0) {
    if (dryRun) {
      console.log('\n--- DRY RUN OUTPUT ---');
      console.log(summaryContent);
    } else {
      const dailyPath = await appendToDaily(summaryContent);
      console.log(`\nWrote ${totalEvents} events to ${dailyPath}`);
    }
  } else {
    console.log('\nNo new events to summarize');
  }
  
  if (!dryRun) {
    await saveState(state);
  }
  
  console.log(`\n=== Done: ${totalEvents} events from ${sessions.length} sessions ===`);
}

main().catch(console.error);
