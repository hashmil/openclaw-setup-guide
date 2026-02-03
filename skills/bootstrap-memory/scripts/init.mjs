#!/usr/bin/env node
/**
 * Initialize a new entity in the PARA knowledge graph
 * Usage: node init.mjs <type> <name> [facts...]
 * Example: node init.mjs project "oracle-face" "Runs on port 3333" "Uses SSE"
 */

import { mkdir, writeFile, readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';

const MEMORY_DIR = join(process.env.HOME, 'clawd', 'memory-system');

function generateFactId(existingFacts = []) {
  const nums = existingFacts.map(f => parseInt(f.id.split('-')[1]));
  const max = nums.length > 0 ? Math.max(...nums) : 0;
  return `fact-${String(max + 1).padStart(3, '0')}`;
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function initEntity(type, name, initialFacts = []) {
  const slug = slugify(name);
  let entityPath;
  
  // Determine path based on type
  switch (type) {
    case 'project':
      entityPath = join(MEMORY_DIR, 'life', 'projects', slug);
      break;
    case 'person':
      entityPath = join(MEMORY_DIR, 'life', 'areas', 'people', slug);
      break;
    case 'company':
      entityPath = join(MEMORY_DIR, 'life', 'areas', 'companies', slug);
      break;
    case 'area':
      entityPath = join(MEMORY_DIR, 'life', 'areas', slug);
      break;
    case 'resource':
      entityPath = join(MEMORY_DIR, 'life', 'resources', slug);
      break;
    default:
      console.error(`Unknown entity type: ${type}`);
      process.exit(1);
  }
  
  // Check if already exists
  if (existsSync(entityPath)) {
    console.error(`Entity already exists: ${entityPath}`);
    process.exit(1);
  }
  
  // Create directory
  await mkdir(entityPath, { recursive: true });
  
  const now = new Date().toISOString();
  
  // Build facts
  const facts = initialFacts.map((text, idx) => ({
    id: `fact-${String(idx + 1).padStart(3, '0')}`,
    fact: text,
    category: 'context',
    timestamp: now,
    status: 'active',
    supersededBy: null,
    relatedEntities: [],
    lastAccessed: now,
    accessCount: 1
  }));
  
  // Write facts.json
  await writeFile(
    join(entityPath, 'facts.json'),
    JSON.stringify({ entityId: `${type}s/${slug}`, facts }, null, 2)
  );
  
  // Write initial summary.md
  const summary = `# ${name}\n\n## Hot Facts\n\n${facts.map(f => `- ${f.fact}`).join('\n')}\n\n## Warm Facts\n\n_No warm facts yet._\n\n## Related Entities\n\n_None yet._\n`;
  await writeFile(join(entityPath, 'summary.md'), summary);
  
  // Update index.json
  const indexPath = join(MEMORY_DIR, 'index.json');
  let index = { entities: { projects: [], areas: { people: [], companies: [] }, resources: [] } };
  
  if (existsSync(indexPath)) {
    index = JSON.parse(await readFile(indexPath, 'utf-8'));
  }
  
  const entityRef = { name, slug, path: entityPath.replace(MEMORY_DIR, ''), created: now };
  
  if (type === 'project') {
    index.entities.projects.push(entityRef);
  } else if (type === 'person') {
    index.entities.areas.people.push(entityRef);
  } else if (type === 'company') {
    index.entities.areas.companies.push(entityRef);
  } else if (type === 'area' || type === 'resource') {
    index.entities.resources.push(entityRef);
  }
  
  index.lastUpdated = now;
  await writeFile(indexPath, JSON.stringify(index, null, 2));
  
  console.log(`Created ${type}: ${name}`);
  console.log(`Path: ${entityPath}`);
  console.log(`Facts: ${facts.length}`);
}

// CLI
const [type, name, ...facts] = process.argv.slice(2);

if (!type || !name) {
  console.error('Usage: node init.mjs <type> <name> [facts...]');
  console.error('Types: project, person, company, area, resource');
  process.exit(1);
}

initEntity(type, name, facts).catch(console.error);
