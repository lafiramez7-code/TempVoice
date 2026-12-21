const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.join(__dirname, '..', '..', 'data');

function ensureDataDir() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
}

function readJson(name, fallback) {
  ensureDataDir();
  const file = path.join(dataDir, name);
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(name, value) {
  ensureDataDir();
  const file = path.join(dataDir, name);
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

module.exports = { readJson, writeJson };
