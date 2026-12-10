// Oddiy .env o'quvchi (dotenv paketisiz). Muhitda bor qiymatlar ustidan yozilmaydi.
const fs = require('fs');
const path = require('path');
module.exports = function loadEnv(root = path.join(__dirname, '..')) {
  for (const name of ['.env.local', '.env']) {
    const p = path.join(root, name);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
};
