#!/bin/bash
set -e

echo "🛡️ Installing ClawDex (Malware Scanner)..."
if npx clawhub install clawdex; then
    echo "✅ ClawDex installed."
else
    echo "❌ Failed to install ClawDex."
    exit 1
fi

echo "🐝 Installing HiveFence (Injection Defense)..."
if npx clawhub install hivefence; then
    echo "✅ HiveFence installed."
else
    echo "❌ Failed to install HiveFence."
    exit 1
fi

echo "🔒 Security stack installation complete."
echo "Run 'clawdex scan' to verify existing skills."
