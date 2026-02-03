#!/usr/bin/env node
/**
 * Extract facts from daily notes AND session transcripts - v3
 * Filters noise, extracts durable facts, cross-links entities
 * Now includes session transcript scanning for complete recall
 */

import { readdir, readFile, writeFile, stat } from 'fs/promises';
import { existsSync } from 'fs';
import { join, basename } from 'path';

const MEMORY_DIR = join(process.env.HOME, 'clawd', 'memory-system');
const DAILY_DIR = join(MEMORY_DIR, 'daily');
const STATE_FILE = join(MEMORY_DIR, 'extraction-state.json');

// NOISE PATTERNS - filter these out
const NOISE_PATTERNS = [
  /^\[message_id:\s*\S+\]$/i,
  /^\[from:\s*Hash Milhan/i,
  /^\[Discord Guild/i,
  /^\[Telegram Hash Milhan/i,
  /^\[Telegram/i,
  /^\[System:/i,
  /^user:\s*\[/i,
  /^assistant:/i,
  /^\+\d+[smhd]\s+\d{4}-\d{2}-\d{2}/i,
  /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/i,
  /^id:\d+$/i,
  /^UTC\]$/i,
  /^\*\*[^*]+\*\*:$/i,
  /^-?\s*\[?\d{4}-\d{2}-\d{2}/,
];

// DURABLE FACT INDICATORS
const DURABLE_PATTERNS = {
  milestone: /\b(launched|shipped|completed|achieved|released|deployed|created|built|finished|merged|committed|delivered|generated|tested|configured|installed|upgraded|migrated)\b/i,
  status: /\b(runs on|uses|built with|migrated to|switched to|hosted on|served on|configured with|depends on|currently reading|reading|finished|watching|parked|abandoned)\b/i,
  preference: /\b(prefers|likes|wants|doesn't like|avoid|values|appreciates|enjoys|loves|hates|favorite)\b/i,
  relationship: /\b(works with|knows|met|introduced|connected to|friends with|collaborates with)\b/i,
  technical: /\b(port|API|endpoint|database|server|config|host|url|domain|repo|git|github|cloudflare|deploy|model|prompt|image|generated)\b/i,
  creative: /\b(image|picture|photo|avatar|profile pic|selfie|generated|created|designed|drew|render)\b/i
};

// LOW-VALUE PATTERNS - skip these
const SKIP_PATTERNS = [
  /^can you/i,
  /^how are you/i,
  /^tell me why/i,
  /^i think so/i,
  /^hey\s+hash/i,
  /^hi\s+hash/i,
  /^hello$/i,
  /^ok$/i,
  /^okay$/i,
  /^yes$/i,
  /^no$/i,
  /^thanks$/i,
  /fresh session/i,
  /background task/i,
  /just completed/i,
  /check memory/i,
  /do we need/i,
  /back to/i,
  /HEARTBEAT_OK/i,
  /NO_REPLY/i,
];

// SESSION-SPECIFIC PATTERNS - high-value events in sessions
const SESSION_EVENT_PATTERNS = {
  imageGeneration: /\b(generated|created|rendered)\s+(an?\s+)?(image|picture|photo|avatar|selfie|profile)\b/i,
  configChange: /\b(configured|changed|updated|switched|set)\s+(model|config|setting|provider)\b/i,
  projectWork: /\b(working on|building|implementing|fixing|debugging|deploying)\s+\w+/i,
  decisionMade: /\b(decided|chose|picked|selected|going with|let's use)\b/i,
  problemSolved: /\b(fixed|solved|resolved|figured out|got it working)\b/i,
  learning: /\b(learned|discovered|realized|found out|turns out)\b/i,
  recommendation: /\b(recommend|suggestion|try|should|could use)\b/i,
};

// ENTITIES TO TRACK - detect these in sessions (Customize these for your setup)
const ENTITY_KEYWORDS = {
  'cc-workout': ['workout', 'exercise', 'training', 'rdl', 'floor press', 'row', 'squat', 'deadlift', 'curl', 'knee', 'pain-free'],
  'arabic-coach': ['arabic', 'lesson', 'vocabulary', 'dialect', 'egyptian', 'levantine'],
  'book-tracking': ['book', 'reading', 'kindle', 'red rising', 'golden son', 'mistborn', 'acotar', 'fantasy', 'sci-fi'],
  'tv-tracking': ['tv', 'show', 'series', 'watching', 'episode', 'season'],
  'clawdbot': ['openclaw', 'gateway', 'discord', 'telegram', 'config', 'plugin', 'channel'],
  'oracle-face': ['oracle', 'avatar', 'profile picture', 'selfie', 'image of myself', 'what i look like'],
  'hash': ['hash', 'preference', 'likes', 'wants', 'timezone', 'dubai'],
};

// WORKOUT PATTERNS
const WORKOUT_PATTERNS = {
  exerciseLine: /^\s*[-*]\s*\*\*([^*]+)\*\*\s*[|:]\s*(.+)$/i,
  hasWorkoutData: /\b(\d+×\d+|\d+\.\d+kg|HEAVY|MEDIUM|LIGHT|RPE\s*\d+|@\s*\d+\.?\d*kg)\b/i,
  milestone: /\b(TENTH|tenth|consecutive|pain.?free)\b/i,
};

const EXERCISE_NAMES = [
  'rdl', 'romanian deadlift', 'deadlift', 'floor press', 'bench press', 'press',
  'row', 'rows', 'db row', 'dumbbell row', 'shoulder press', 'overhead press', 'ohp',
  'dead bug', 'dead bugs', 'curl', 'curls', 'bicep curl', 'box squat', 'squat', 
  'goblet squat', 'lunge', 'lunges', 'hammer curl'
];

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function isNoise(text) {
  const trimmed = text.trim();
  if (trimmed.length < 20) return true;
  if (trimmed.length > 300) return true;
  
  for (const pattern of NOISE_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }
  
  for (const pattern of SKIP_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }
  
  if (/\b[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\b/i.test(trimmed)) return true;
  if (/\[message_id:\s*\d+\]/i.test(trimmed)) return true;
  
  return false;
}

function cleanText(text) {
  return text
    .replace(/\[Discord Guild[^\]]*\]/g, '')
    .replace(/\[Telegram[^\]]*\]/g, '')
    .replace(/\[from:[^\]]*\]/g, '')
    .replace(/\[message_id:[^\]]*\]/g, '')
    .replace(/\[System:[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[^a-zA-Z]+/, '')
    .trim();
}

function categorizeFact(text) {
  for (const [category, pattern] of Object.entries(DURABLE_PATTERNS)) {
    if (pattern.test(text)) return category;
  }
  return 'context';
}

function isDurableFact(text) {
  for (const pattern of Object.values(DURABLE_PATTERNS)) {
    if (pattern.test(text)) return true;
  }
  
  if (/\b(v\d+\.\d+|\d+\s*(gb|mb|kb|px|em|rem|%|kg|km|m|h|min|sec)|\/\w+|\.\w{2,}|github\.com|cloudflare|localhost:\d+)\b/i.test(text)) return true;
  if (/\b(config|setting|option|flag|env|variable|param|port \d+)\b/i.test(text)) return true;
  if (/\b(architecture|design|pattern|approach|strategy|decision|chose|picked|selected)\b/i.test(text)) return true;
  if (/\b(problem|issue|error|bug|fix|solution|solved|workaround)\b/i.test(text)) return true;
  
  return false;
}

function isHighValueSessionEvent(text) {
  for (const pattern of Object.values(SESSION_EVENT_PATTERNS)) {
    if (pattern.test(text)) return true;
  }
  return false;
}

function detectEntityFromText(text) {
  const lower = text.toLowerCase();
  const matches = [];
  
  for (const [entity, keywords] of Object.entries(ENTITY_KEYWORDS)) {
    for (const keyword of keywords) {
      if (lower.includes(keyword.toLowerCase())) {
        matches.push(entity);
        break;
      }
    }
  }
  
  return [...new Set(matches)];
}

function extractSentences(text) {
  const cleaned = text
    .replace(/<!--.*?-->/gs, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '');
  
  const sentences = [];
  
  const basicSplit = cleaned
    .split(/(?<=[.!?])\s+/)
    .map(s => cleanText(s))
    .filter(s => s.length > 0);
  
  sentences.push(...basicSplit);
  
  const bulletPattern = /^\s*[-*]\s*\*\*([^*]+)\*\*[:\s]+(.+)$/gm;
  let match;
  while ((match = bulletPattern.exec(cleaned)) !== null) {
    const header = match[1].trim();
    const content = match[2].trim();
    const combined = `${header}: ${content}`;
    if (combined.length > 30 && combined.length < 250) {
      sentences.push(combined);
    }
  }
  
  return [...new Set(sentences)];
}

async function loadIndex() {
  const indexPath = join(MEMORY_DIR, 'index.json');
  return JSON.parse(await readFile(indexPath, 'utf-8'));
}

async function loadEntityFacts(entityPath) {
  const factsPath = join(MEMORY_DIR, entityPath, 'facts.json');
  if (!existsSync(factsPath)) return { entityId: '', facts: [] };
  return JSON.parse(await readFile(factsPath, 'utf-8'));
}

async function saveEntityFacts(entityPath, data) {
  const factsPath = join(MEMORY_DIR, entityPath, 'facts.json');
  await writeFile(factsPath, JSON.stringify(data, null, 2));
}

async function loadExtractionState() {
  if (!existsSync(STATE_FILE)) {
    return { processedSessions: {}, lastRun: null };
  }
  return JSON.parse(await readFile(STATE_FILE, 'utf-8'));
}

async function saveExtractionState(state) {
  state.lastRun = new Date().toISOString();
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2));
}

async function getEntityMentions(content) {
  const mentions = {};
  const index = await loadIndex();
  
  const allEntities = [
    ...index.entities.projects.map(e => ({ ...e, type: 'project' })),
    ...index.entities.areas.people.map(e => ({ ...e, type: 'person' })),
    ...(index.entities.areas.tracking || []).map(e => ({ ...e, type: 'area' })),
    ...index.entities.resources.map(e => ({ ...e, type: 'resource' }))
  ];
  
  for (const entity of allEntities) {
    const namePattern = new RegExp(`\\b${entity.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const slugPattern = new RegExp(`\\b${entity.slug.replace(/-/g, '[ -]?')}\\b`, 'i');
    
    let count = 0;
    if (namePattern.test(content)) count += 2;
    if (slugPattern.test(content)) count += 1;
    
    if (count > 0) {
      mentions[entity.slug] = { ...entity, count };
    }
  }
  
  return mentions;
}

function findRelatedEntities(text, currentEntity, allMentions) {
  const related = [];
  for (const [slug, entity] of Object.entries(allMentions)) {
    if (slug !== currentEntity && text.toLowerCase().includes(entity.name.toLowerCase())) {
      related.push(entity.path.replace(/^\//, ''));
    }
  }
  return related;
}

function isExerciseLine(text) {
  const lower = text.toLowerCase();
  return EXERCISE_NAMES.some(name => lower.includes(name.toLowerCase()));
}

function extractWorkoutFacts(content, dateStr) {
  const facts = [];
  const lines = content.split('\n');
  let inWorkoutSection = false;
  let workoutMilestone = null;
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    
    if (/^##+\s*(workout|training|exercise|session)/i.test(trimmed)) {
      inWorkoutSection = true;
      continue;
    }
    
    if (inWorkoutSection && /^##+\s/.test(trimmed) && !/workout|training|exercise|session/i.test(trimmed)) {
      inWorkoutSection = false;
    }
    
    if (WORKOUT_PATTERNS.milestone.test(trimmed) && /pain.?free|session/i.test(trimmed)) {
      const clean = trimmed.replace(/^[-*]\s*/, '').replace(/\*\*/g, '');
      if (clean.length > 20 && clean.length < 200) {
        workoutMilestone = clean;
      }
    }
    
    if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
      if (isExerciseLine(trimmed) && WORKOUT_PATTERNS.hasWorkoutData.test(trimmed)) {
        let clean = trimmed.replace(/^[-*]\s*/, '').replace(/\*\*/g, '');
        const parts = clean.split(/\s*[|:]\s*/);
        if (parts.length >= 2) {
          const exerciseName = parts[0].trim();
          const details = parts.slice(1).join(' | ').trim();
          const structured = `${exerciseName}: ${details}`;
          if (structured.length > 20 && structured.length < 300) {
            facts.push({
              sentence: structured,
              category: 'milestone',
              type: 'exercise'
            });
          }
        }
      }
    }
  }
  
  if (workoutMilestone) {
    facts.push({
      sentence: workoutMilestone,
      category: 'milestone',
      type: 'milestone'
    });
  }
  
  return facts;
}

// ============ SESSION TRANSCRIPT EXTRACTION ============

async function extractFromSessionTranscript(sessionPath, state) {
  const sessionId = basename(sessionPath, '.jsonl');
  const stats = await stat(sessionPath);
  const lastModified = stats.mtime.toISOString();
  
  // Check if already processed (and not modified since)
  if (state.processedSessions[sessionId]?.lastModified === lastModified) {
    return { extracted: 0, skipped: true };
  }
  
  const content = await readFile(sessionPath, 'utf-8');
  const lines = content.split('\n').filter(l => l.trim());
  
  const extracted = [];
  const seenFacts = new Set();
  
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      
      // Only process user and assistant messages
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
      
      if (!textContent.trim()) continue;
      
      // Clean the text
      const cleaned = cleanText(textContent);
      if (isNoise(cleaned)) continue;
      
      // Check if it's a high-value event
      const isHighValue = isHighValueSessionEvent(cleaned) || isDurableFact(cleaned);
      if (!isHighValue) continue;
      
      // Detect entities mentioned
      const entities = detectEntityFromText(cleaned);
      if (entities.length === 0) {
        // Default to general context if no specific entity
        entities.push('hash');
      }
      
      // Extract key facts from the text
      const sentences = extractSentences(cleaned);
      
      for (const sentence of sentences) {
        if (sentence.length < 25 || sentence.length > 250) continue;
        if (isNoise(sentence)) continue;
        if (!isDurableFact(sentence) && !isHighValueSessionEvent(sentence)) continue;
        
        // Deduplicate
        const factKey = sentence.toLowerCase().substring(0, 50);
        if (seenFacts.has(factKey)) continue;
        seenFacts.add(factKey);
        
        const category = categorizeFact(sentence);
        
        for (const entity of entities) {
          extracted.push({
            sentence,
            entity,
            category,
            sessionId,
            timestamp: obj.timestamp || obj.message.timestamp,
            role
          });
        }
      }
    } catch (e) {
      // Skip malformed lines
      continue;
    }
  }
  
  // Update state
  state.processedSessions[sessionId] = {
    lastModified,
    extractedCount: extracted.length,
    processedAt: new Date().toISOString()
  };
  
  return { extracted, skipped: false };
}

async function findSessionsDir() {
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

async function extractFromAllSessions(state, maxAgeDays = 7) {
  const sessionsDir = await findSessionsDir();
  if (!sessionsDir) {
    console.log('Sessions directory not found');
    return [];
  }
  
  const files = await readdir(sessionsDir);
  const jsonlFiles = files.filter(f => f.endsWith('.jsonl'));
  
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);
  
  const allExtracted = [];
  let processedCount = 0;
  let skippedCount = 0;
  
  for (const file of jsonlFiles) {
    const filePath = join(sessionsDir, file);
    const stats = await stat(filePath);
    
    // Skip old sessions
    if (stats.mtime < cutoffDate) continue;
    
    const result = await extractFromSessionTranscript(filePath, state);
    
    if (result.skipped) {
      skippedCount++;
    } else {
      processedCount++;
      allExtracted.push(...result.extracted);
    }
  }
  
  console.log(`  Sessions: ${processedCount} processed, ${skippedCount} unchanged, ${allExtracted.length} facts found`);
  
  return allExtracted;
}

// ============ ENTITY PATH MAPPING ============

function getEntityPath(entitySlug) {
  const pathMap = {
    'cc-workout': 'life/projects/cc-workout',
    'arabic-coach': 'life/projects/arabic-coach',
    'book-tracking': 'life/areas/book-tracking',
    'tv-tracking': 'life/areas/tv-tracking',
    'clawdbot': 'life/projects/clawdbot',
    'oracle-face': 'life/projects/oracle-face',
    'hash': 'life/areas/people/hash',
    'uk-rental-tax-dashboard': 'life/projects/uk-rental-tax-dashboard',
  };
  return pathMap[entitySlug] || `life/areas/${entitySlug}`;
}

// ============ DAILY NOTES EXTRACTION ============

async function extractFactsFromDaily(dateStr, filename = null) {
  const dailyFile = filename || `${dateStr}.md`;
  const dailyPath = join(DAILY_DIR, dailyFile);
  if (!existsSync(dailyPath)) {
    return 0;
  }
  
  const content = await readFile(dailyPath, 'utf-8');
  
  if (content.includes('<!-- extracted-v3 -->')) {
    console.log(`  Already extracted: ${dailyFile}`);
    return 0;
  }
  
  console.log(`Processing: ${dailyFile}`);
  
  const mentions = await getEntityMentions(content);
  const sentences = extractSentences(content);
  
  const extracted = [];
  
  for (const sentence of sentences) {
    if (isNoise(sentence)) continue;
    
    for (const [slug, entity] of Object.entries(mentions)) {
      const mentionsEntity = sentence.toLowerCase().includes(entity.name.toLowerCase()) ||
          sentence.toLowerCase().includes(slug.replace(/-/g, ' '));
      
      if (mentionsEntity) {
        const isDurable = isDurableFact(sentence);
        const isSubstantial = sentence.length > 50;
        
        if (!isDurable && !isSubstantial) continue;
        
        const category = categorizeFact(sentence);
        const related = findRelatedEntities(sentence, slug, mentions);
        
        extracted.push({
          sentence,
          entity: slug,
          entityType: entity.type,
          category: isDurable ? category : 'context',
          relatedEntities: related,
          date: dateStr
        });
        
        break;
      }
    }
  }
  
  // Extract workout-specific facts
  const workoutFacts = extractWorkoutFacts(content, dateStr);
  
  // Group by entity
  const byEntity = {};
  for (const fact of extracted) {
    if (!byEntity[fact.entity]) byEntity[fact.entity] = [];
    byEntity[fact.entity].push(fact);
  }
  
  if (workoutFacts.length > 0) {
    if (!byEntity['cc-workout']) byEntity['cc-workout'] = [];
    for (const wf of workoutFacts) {
      byEntity['cc-workout'].push({
        sentence: wf.sentence,
        entity: 'cc-workout',
        entityType: 'project',
        category: wf.category,
        relatedEntities: ['life/areas/people/hash'],
        date: dateStr
      });
    }
  }
  
  // Save to entity facts
  for (const [slug, facts] of Object.entries(byEntity)) {
    const entity = mentions[slug];
    const entityPath = entity?.path || getEntityPath(slug);
    const existing = await loadEntityFacts(entityPath);
    
    const now = new Date().toISOString();
    let factNum = existing.facts.length;
    
    for (const fact of facts) {
      factNum++;
      existing.facts.push({
        id: `fact-${String(factNum).padStart(3, '0')}`,
        fact: fact.sentence,
        category: fact.category,
        timestamp: now,
        status: 'active',
        supersededBy: null,
        relatedEntities: fact.relatedEntities || [],
        lastAccessed: now,
        accessCount: 0,
        tier: 'hot'
      });
    }
    
    await saveEntityFacts(entityPath, existing);
    console.log(`    → ${slug}: +${facts.length} facts`);
  }
  
  await writeFile(dailyPath, content + '\n\n<!-- extracted-v3 -->\n');
  
  return extracted.length;
}

// ============ MAIN ============

async function main() {
  const args = process.argv.slice(2);
  const sessionsOnly = args.includes('--sessions-only');
  const dailyOnly = args.includes('--daily-only');
  const reprocess = args.includes('--reprocess');
  const maxDays = parseInt(args.find(a => a.startsWith('--days='))?.split('=')[1] || '7');
  
  console.log('=== Fact Extraction v3 (Daily + Sessions) ===\n');
  
  let state = await loadExtractionState();
  
  if (reprocess) {
    state.processedSessions = {};
    console.log('Reprocessing all sessions...\n');
  }
  
  let totalDailyFacts = 0;
  let totalSessionFacts = 0;
  
  // Extract from daily notes
  if (!sessionsOnly) {
    console.log('--- Daily Notes ---');
    const dates = [];
    for (let i = 0; i < maxDays; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dates.push(d.toISOString().split('T')[0]);
    }
    
    for (const date of dates) {
      const count = await extractFactsFromDaily(date);
      totalDailyFacts += count;
    }
    console.log(`  Daily total: ${totalDailyFacts} facts\n`);
  }
  
  // Extract from session transcripts
  if (!dailyOnly) {
    console.log('--- Session Transcripts ---');
    const sessionFacts = await extractFromAllSessions(state, maxDays);
    
    // Group session facts by entity and save
    const byEntity = {};
    for (const fact of sessionFacts) {
      if (!byEntity[fact.entity]) byEntity[fact.entity] = [];
      byEntity[fact.entity].push(fact);
    }
    
    for (const [entitySlug, facts] of Object.entries(byEntity)) {
      const entityPath = getEntityPath(entitySlug);
      
      // Ensure entity directory exists
      const fullPath = join(MEMORY_DIR, entityPath);
      if (!existsSync(fullPath)) {
        console.log(`  Skipping ${entitySlug} (entity not initialized)`);
        continue;
      }
      
      const existing = await loadEntityFacts(entityPath);
      
      // Deduplicate against existing facts
      const existingFactTexts = new Set(existing.facts.map(f => f.fact.toLowerCase().substring(0, 50)));
      
      const now = new Date().toISOString();
      let factNum = existing.facts.length;
      let addedCount = 0;
      
      for (const fact of facts) {
        const factKey = fact.sentence.toLowerCase().substring(0, 50);
        if (existingFactTexts.has(factKey)) continue;
        existingFactTexts.add(factKey);
        
        factNum++;
        existing.facts.push({
          id: `fact-${String(factNum).padStart(3, '0')}`,
          fact: fact.sentence,
          category: fact.category,
          timestamp: fact.timestamp || now,
          status: 'active',
          supersededBy: null,
          relatedEntities: [],
          lastAccessed: now,
          accessCount: 0,
          tier: 'hot',
          source: 'session',
          sessionId: fact.sessionId
        });
        addedCount++;
      }
      
      if (addedCount > 0) {
        await saveEntityFacts(entityPath, existing);
        console.log(`    → ${entitySlug}: +${addedCount} facts (from sessions)`);
        totalSessionFacts += addedCount;
      }
    }
    
    console.log(`  Session total: ${totalSessionFacts} facts\n`);
  }
  
  await saveExtractionState(state);
  
  console.log(`=== Total: ${totalDailyFacts + totalSessionFacts} facts extracted ===`);
  console.log(`    Daily: ${totalDailyFacts}`);
  console.log(`    Sessions: ${totalSessionFacts}`);
}

main().catch(console.error);
