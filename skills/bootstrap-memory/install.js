#!/usr/bin/env node

import { mkdir, copyFile, readFile, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Configuration
const TARGET_DIR = join(process.env.HOME, 'clawd', 'memory-system');
const CONFIG_PATH = join(process.env.HOME, '.openclaw', 'openclaw.json');

async function setup() {
  console.log('🧠 Bootstrapping PARA Memory System...');
  
  // 1. Create directory structure
  console.log(`Creating directories in ${TARGET_DIR}...`);
  const dirs = [
    'daily',
    'session',
    'scripts',
    'life/projects',
    'life/areas/people',
    'life/areas/companies',
    'life/areas/tracking',
    'life/resources',
    'tacit'
  ];
  
  for (const dir of dirs) {
    await mkdir(join(TARGET_DIR, dir), { recursive: true });
  }

  // 2. Install scripts
  console.log('Installing scripts...');
  const scripts = [
    'init.mjs',
    'extract.mjs',
    'session-summary.mjs',
    'session-buffer.mjs',
    'synthesize.mjs',
    'search.mjs'
  ];
  
  for (const script of scripts) {
    const src = join(__dirname, 'scripts', script);
    const dest = join(TARGET_DIR, 'scripts', script);
    if (existsSync(src)) {
      await copyFile(src, dest);
      console.log(`  - ${script}`);
    } else {
      console.warn(`  ⚠️ Missing source script: ${script}`);
    }
  }

  // 3. Install templates
  console.log('Installing templates...');
  const templates = [
    { src: 'index.json', dest: 'index.json' },
    { src: 'HEARTBEAT.md', dest: '../HEARTBEAT.md' } // One level up, in workspace root
  ];
  
  for (const t of templates) {
    const src = join(__dirname, 'templates', t.src);
    const dest = join(TARGET_DIR, t.dest);
    
    if (!existsSync(dest)) {
      await copyFile(src, dest);
      console.log(`  - ${t.dest}`);
    } else {
      console.log(`  - ${t.dest} (already exists, skipping)`);
    }
  }

  // 4. Configure OpenClaw
  console.log('Configuring OpenClaw settings...');
  if (existsSync(CONFIG_PATH)) {
    const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
    
    // Ensure structure
    config.agents = config.agents || {};
    config.agents.defaults = config.agents.defaults || {};
    
    // Memory settings
    config.agents.defaults.memorySearch = {
      enabled: true,
      provider: "openai",
      model: "text-embedding-3-small",
      sources: ["memory", "sessions"],
      apiKey: "env:OPENAI_API_KEY",
      extraPaths: [
        join(TARGET_DIR, "life"),
        join(TARGET_DIR, "tacit")
      ]
    };
    
    await writeFile(CONFIG_PATH, JSON.stringify(config, null, 2));
    console.log('  ✅ openclaw.json updated');
  } else {
    console.warn(`  ⚠️ Config not found at ${CONFIG_PATH}`);
  }

  console.log('\n✨ Setup complete! Memory system is ready.');
  console.log(`📂 Location: ${TARGET_DIR}`);
  console.log('🔄 Restart OpenClaw to apply config changes.');
}

setup().catch(console.error);
