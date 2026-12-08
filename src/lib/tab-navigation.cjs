const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');

function tabNavigation(directory, navigate) {
  const pending = new Set();
  return async name => {
    if (!/^cd-[a-zA-Z0-9_-]+\.ready$/.test(name) || pending.has(name)) return;
    pending.add(name);
    const folder = path.join(directory, name.slice(0, -6));
    const request = path.join(folder, 'path');
    const reply = path.join(folder, 'reply');
    const staging = path.join(folder, 'result');
    try {
      let target;
      try {
        const source = await fs.readFile(request, { encoding: 'utf8', flag: constants.O_RDONLY | constants.O_NONBLOCK });
        await fs.unlink(request);
        target = JSON.parse(source);
      } catch (error) { if (error.code === 'ENOENT') return; throw error; }
      let result = {};
      try {
        if (typeof target !== 'string' || !path.isAbsolute(target) || target.includes('\0')) throw new Error('Choose an absolute directory.');
        await navigate(target);
      } catch (error) { result = { error: error.message }; }
      await fs.writeFile(staging, JSON.stringify(result), { mode: 0o600, flag: 'wx' });
      await fs.rename(staging, reply);
    } catch (error) {
      if (error.code !== 'ENOENT') process.stderr.write(`yhwh: ${error.message}\n`);
    } finally { pending.delete(name); }
  };
}

module.exports = { tabNavigation };
