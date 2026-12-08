const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { gunzip } = require('node:zlib');
const { program } = require('../../lib/keys.cjs');
const { root } = require('../../lib/paths.cjs');

const section = /^(.+)\.([1-9nlo][\da-z]*)(?:\.(gz|xz|bz2|zst))?$/i;
const text = /^(.+)\.(md|txt)$/i;
const limit = 1024 * 1024;

function manualRoots(env) {
  const homePrefix = path.join(os.homedir(), '.global');
  const configured = env.PREFIX && path.resolve(env.PREFIX === '~' ? os.homedir()
    : env.PREFIX.startsWith('~/') ? path.join(os.homedir(), env.PREFIX.slice(2)) : env.PREFIX);
  const prefixes = new Set([homePrefix, ...(configured ? [configured] : [])]);
  return [...[...prefixes].flatMap(prefix => [path.join(prefix, 'etc/man'), path.join(prefix, 'usr/share/man'),
    path.join(prefix, 'share/man')]), path.join(root, 'share/man')];
}

async function listManuals(env = process.env) {
  const pages = new Map();
  async function visit(directory, depth) {
    const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory() && depth) { await visit(file, depth - 1); continue; }
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      const match = section.exec(entry.name), plain = text.exec(entry.name);
      if (!match && !plain) continue;
      const name = match?.[1] || plain[1], number = match?.[2] || '';
      const key = name.toLowerCase() + '/' + number;
      if (!pages.has(key)) pages.set(key, { name, section: number, file });
    }
  }
  for (const directory of manualRoots(env)) await visit(directory, 2);
  return [...pages.values()].sort((a, b) => a.name.localeCompare(b.name) || a.section.localeCompare(b.section));
}

async function readManual(filename, env = process.env) {
  if (typeof filename !== 'string' || !(await listManuals(env)).some(page => page.file === filename)) {
    throw new Error('That manual is unavailable.');
  }
  const stat = await fs.stat(filename);
  if (!stat.isFile() || stat.size > limit) throw new Error('This manual exceeds the reader’s size limit.');
  if (section.test(path.basename(filename))) {
    try {
      const result = await program('man', ['-l', filename], { cwd: path.dirname(filename),
        env: { ...env, MANOPT: '', MANPAGER: 'cat', PAGER: 'cat', MANWIDTH: '92', GROFF_NO_SGR: '1' }, timeout: 5000 });
      if (result.code === 0 && result.stdout.trim()) return result.stdout.replace(/[^\n]\x08/g, '').trimEnd();
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const bytes = await fs.readFile(filename);
  if (filename.endsWith('.gz')) return (await promisify(gunzip)(bytes, { maxOutputLength: limit })).toString('utf8').trimEnd();
  if (/\.(xz|bz2|zst)$/.test(filename)) throw new Error('This compressed manual needs the host man formatter.');
  return bytes.toString('utf8').trimEnd();
}

module.exports = { listManuals, readManual };
