#!/usr/bin/env node
/**
 * Weekly synthesis: apply memory decay and rewrite summaries
 * Run every Sunday
 */

import { readdir, readFile, writeFile } from 'fs/promises';
import { join } from 'path';

const MEMORY_DIR = join(process.env.HOME, 'clawd', 'memory-system');

function daysSince(dateStr) {
  const date = new Date(dateStr);
  const now = new Date();
  return Math.floor((now - date) / (1000 * 60 * 60 * 24));
}

function getTier(fact) {
  const days = daysSince(fact.lastAccessed);
  const count = fact.accessCount;
  
  // Hot: accessed in last 7 days, OR high frequency (>10) within 14 days
  if (days <= 7 || (count > 10 && days <= 14)) return 'hot';
  
  // Warm: accessed 8-30 days ago, OR moderate frequency within 21 days
  if (days <= 30 || (count > 5 && days <= 21)) return 'warm';
  
  // Cold: everything else
  return 'cold';
}

async function loadEntityFacts(entityPath) {
  const factsPath = join(MEMORY_DIR, entityPath, 'facts.json');
  return JSON.parse(await readFile(factsPath, 'utf-8'));
}

async function synthesizeEntity(entityPath, entityName) {
  console.log(`\nSynthesizing: ${entityName}`);
  
  const data = await loadEntityFacts(entityPath);
  
  // Categorize facts by tier
  const tiers = { hot: [], warm: [], cold: [] };
  
  for (const fact of data.facts) {
    if (fact.status !== 'active') continue;
    const tier = getTier(fact);
    fact.tier = tier;
    tiers[tier].push(fact);
  }
  
  // Sort within tiers by accessCount (descending)
  tiers.hot.sort((a, b) => b.accessCount - a.accessCount);
  tiers.warm.sort((a, b) => b.accessCount - a.accessCount);
  
  console.log(`  Hot: ${tiers.hot.length}, Warm: ${tiers.warm.length}, Cold: ${tiers.cold.length}`);
  
  // Build summary.md
  let summary = `# ${entityName}\n\n`;
  
  // Hot section
  summary += `## Hot Facts\n\n`;
  if (tiers.hot.length > 0) {
    for (const fact of tiers.hot) {
      summary += `- **${fact.category.toUpperCase()}**: ${fact.fact}\n`;
    }
  } else {
    summary += `_No hot facts. Consider reviewing this entity._\n`;
  }
  summary += `\n`;
  
  // Warm section
  summary += `## Warm Facts\n\n`;
  if (tiers.warm.length > 0) {
    for (const fact of tiers.warm) {
      summary += `- ${fact.fact} (${fact.category}, ${fact.accessCount} accesses)\n`;
    }
  } else {
    summary += `_No warm facts._\n`;
  }
  summary += `\n`;
  
  // Stats section
  summary += `## Memory Stats\n\n`;
  summary += `- Total facts: ${data.facts.length}\n`;
  summary += `- Active: ${data.facts.filter(f => f.status === 'active').length}\n`;
  summary += `- Superseded: ${data.facts.filter(f => f.status === 'superseded').length}\n`;
  summary += `- Cold facts (searchable): ${tiers.cold.length}\n`;
  summary += `\n`;
  
  // Related entities
  const related = new Set();
  for (const fact of [...tiers.hot, ...tiers.warm]) {
    for (const entity of fact.relatedEntities) {
      related.add(entity);
    }
  }
  
  summary += `## Related Entities\n\n`;
  if (related.size > 0) {
    for (const entity of related) {
      summary += `- ${entity}\n`;
    }
  } else {
    summary += `_No related entities._\n`;
  }
  
  // Write summary
  await writeFile(join(MEMORY_DIR, entityPath, 'summary.md'), summary);
  
  // Update facts.json with tiers
  await writeFile(
    join(MEMORY_DIR, entityPath, 'facts.json'),
    JSON.stringify(data, null, 2)
  );
  
  return { hot: tiers.hot.length, warm: tiers.warm.length, cold: tiers.cold.length };
}

async function main() {
  console.log('=== Weekly Synthesis ===');
  console.log(`Running: ${new Date().toISOString()}`);
  
  const index = JSON.parse(await readFile(join(MEMORY_DIR, 'index.json'), 'utf-8'));
  const allEntities = [
    ...index.entities.projects.map(e => ({ ...e, type: 'project' })),
    ...index.entities.areas.people.map(e => ({ ...e, type: 'person' })),
    ...index.entities.areas.companies.map(e => ({ ...e, type: 'company' })),
    ...index.entities.resources.map(e => ({ ...e, type: 'resource' }))
  ];
  
  let stats = { hot: 0, warm: 0, cold: 0 };
  
  for (const entity of allEntities) {
    const result = await synthesizeEntity(entity.path, entity.name);
    stats.hot += result.hot;
    stats.warm += result.warm;
    stats.cold += result.cold;
  }
  
  console.log(`\n=== Summary ===`);
  console.log(`Entities processed: ${allEntities.length}`);
  console.log(`Total facts: Hot=${stats.hot}, Warm=${stats.warm}, Cold=${stats.cold}`);
}

main().catch(console.error);
