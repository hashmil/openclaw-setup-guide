#!/usr/bin/env node
/**
 * Search utility for OpenClaw integration
 * Returns ranked snippets from summaries and active facts
 */

import { readFile, readdir } from 'fs/promises';
import { join } from 'path';

const MEMORY_DIR = join(process.env.HOME, 'clawd', 'memory-system');

async function loadIndex() {
  const indexPath = join(MEMORY_DIR, 'index.json');
  return JSON.parse(await readFile(indexPath, 'utf-8'));
}

async function searchSummaries(query) {
  const index = await loadIndex();
  const allEntities = [
    ...index.entities.projects.map(e => ({ ...e, type: 'project' })),
    ...index.entities.areas.people.map(e => ({ ...e, type: 'person' })),
    ...index.entities.areas.companies.map(e => ({ ...e, type: 'company' })),
    ...index.entities.resources.map(e => ({ ...e, type: 'resource' }))
  ];
  
  const results = [];
  const queryLower = query.toLowerCase();
  const queryWords = queryLower.split(/\s+/).filter(w => w.length > 2);
  
  for (const entity of allEntities) {
    try {
      // Search summary
      const summaryPath = join(MEMORY_DIR, entity.path, 'summary.md');
      const summary = await readFile(summaryPath, 'utf-8');
      
      let score = 0;
      const summaryLower = summary.toLowerCase();
      
      // Title match
      if (summaryLower.includes(queryLower)) score += 10;
      
      // Word matches
      for (const word of queryWords) {
        if (summaryLower.includes(word)) score += 1;
      }
      
      if (score > 0) {
        results.push({
          entity: entity.name,
          type: entity.type,
          path: entity.path,
          score,
          source: 'summary',
          snippet: summary.slice(0, 500)
        });
      }
      
      // Search active facts
      const factsPath = join(MEMORY_DIR, entity.path, 'facts.json');
      const { facts } = JSON.parse(await readFile(factsPath, 'utf-8'));
      
      for (const fact of facts) {
        if (fact.status !== 'active') continue;
        
        const factLower = fact.fact.toLowerCase();
        let factScore = 0;
        
        if (factLower.includes(queryLower)) factScore += 5;
        for (const word of queryWords) {
          if (factLower.includes(word)) factScore += 0.5;
        }
        
        if (fact.tier === 'hot') factScore *= 2;
        if (fact.tier === 'warm') factScore *= 1.2;
        
        if (factScore > 0) {
          results.push({
            entity: entity.name,
            type: entity.type,
            path: entity.path,
            score: factScore,
            source: 'fact',
            category: fact.category,
            tier: fact.tier,
            snippet: fact.fact,
            factId: fact.id
          });
        }
      }
    } catch (e) {
      // Entity might not have all files yet
    }
  }
  
  // Sort by score descending
  results.sort((a, b) => b.score - a.score);
  
  return results;
}

async function main() {
  const query = process.argv.slice(2).join(' ');
  
  if (!query) {
    console.error('Usage: node search.mjs <query>');
    process.exit(1);
  }
  
  console.log(`Searching: "${query}"\n`);
  
  const results = await searchSummaries(query);
  
  if (results.length === 0) {
    console.log('No results found.');
    return;
  }
  
  console.log(`Found ${results.length} results:\n`);
  
  for (let i = 0; i < Math.min(results.length, 10); i++) {
    const r = results[i];
    console.log(`${i + 1}. ${r.entity} (${r.type}) [${r.source}]`);
    if (r.category) console.log(`   Category: ${r.category}, Tier: ${r.tier}`);
    console.log(`   Score: ${r.score.toFixed(1)}`);
    console.log(`   ${r.snippet.slice(0, 150)}${r.snippet.length > 150 ? '...' : ''}`);
    console.log();
  }
}

// Export for use by other scripts
export { searchSummaries, loadIndex };

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}
