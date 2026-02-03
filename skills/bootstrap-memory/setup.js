const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(process.env.HOME, '.openclaw', 'openclaw.json');

function patchConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(`❌ Config not found at ${CONFIG_PATH}`);
    process.exit(1);
  }

  console.log(`📖 Reading config from ${CONFIG_PATH}...`);
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

  // Ensure structure exists
  config.agents = config.agents || {};
  config.agents.defaults = config.agents.defaults || {};
  
  // Apply memory settings
  console.log('🧠 Configuring memorySearch with OpenAI (env:OPENAI_API_KEY)...');
  config.agents.defaults.memorySearch = {
    enabled: true,
    provider: "openai",
    model: "text-embedding-3-small",
    sources: ["memory", "sessions"],
    apiKey: "env:OPENAI_API_KEY" // Relies on Doppler injection
  };

  // Write back
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  console.log('✅ Config updated. Restart OpenClaw to apply.');
}

patchConfig();
