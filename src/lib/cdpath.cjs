const path = require('node:path');
const os = require('node:os');

function resolveCdpath(cwd, value, home = os.homedir()) {
  if (!value) return [];
  return [...new Set(value.split(path.delimiter).map(item => path.resolve(cwd,
    item === '~' || item.startsWith('~/') ? home + item.slice(1) : item)))];
}

module.exports = { resolveCdpath };
