const fs = require('fs');
const path = require('path');

function listFiles(dir, pattern = /.*/, excludes = []) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const items = fs.readdirSync(dir);
  items.forEach(item => {
    if (excludes.includes(item)) return;
    const itemPath = path.join(dir, item);
    const stat = fs.statSync(itemPath);
    if (stat.isDirectory()) {
      results.push(...listFiles(itemPath, pattern, excludes));
    } else if (pattern.test(item)) {
      results.push(itemPath);
    }
  });
  return results;
}

module.exports = { listFiles };
