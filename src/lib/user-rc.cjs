const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readShellFile, changeShellFile } = require('./shell-file.cjs');
const { parseBindings } = require('./bshrc-format.cjs');

const scopeStart = ": <<'YHWH_SCOPED_SETTINGS'";
const scopeEnd = 'YHWH_SCOPED_SETTINGS';
const importedKeys = '# yhwh-imported-legacy-keys';
const originHeader = /^# yhwh-origin: [^\r\n]+\r?\n/;
const userRc = (home = os.homedir()) => path.join(home, '.rc');
const userRcTarget = (home = os.homedir()) => path.join(home, '.global', 'etc', 'rc');
const legacyShellRc = (home = os.homedir()) => path.join(home, '.bshrc');
function legacyConfig(home) {
  const env = home === os.homedir() ? process.env : {};
  return path.join(env.YHWH_CONFIG_HOME || path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'yhwh'), 'rc');
}
const stat = filename => fs.lstat(filename).catch(error => { if (error.code !== 'ENOENT') throw error; });

function legacyScopes(source) {
  const first = source.split(/\r?\n/).find(line => line.trim() && !line.trimStart().startsWith('#')) || '';
  return /^(?:\/|~(?:\/|$)|\$(?:[a-zA-Z_][\w]*|\{[^}]+\})(?:\/|$))/.test(first)
    || originHeader.test(source) && Boolean(first) && first !== scopeStart && !/[=;()]/.test(first) && !/^(?:alias|export|source|\.)\s/.test(first);
}

function scopedBlock(source) {
  if (source.split(/\r?\n/).includes(scopeEnd)) throw new Error('The app rc scope contains a reserved delimiter.');
  return `${scopeStart}\n${source}${source.endsWith('\n') ? '' : '\n'}${scopeEnd}\n`;
}

function rcParts(source = '') {
  if (legacyScopes(source)) return { shell: '', scoped: source };
  let appScope = false;
  const shell = [], scoped = [];
  for (const line of source.split(/\r?\n/)) {
    if (!appScope && line === scopeStart) { appScope = true; scoped.push(''); }
    else if (appScope && line === scopeEnd) appScope = false;
    else (appScope ? scoped : shell).push(line);
  }
  if (appScope) throw new Error('The app rc has an unterminated settings block.');
  return { shell: shell.join('\n'), scoped: scoped.join('\n') };
}

async function readUserRc(home = os.homedir()) {
  const file = userRc(home), target = userRcTarget(home);
  const link = await stat(file);
  if (link?.isSymbolicLink() && path.resolve(home, await fs.readlink(file)) !== target)
    throw new Error(`${file} already links to another file.`);
  const existing = await stat(target);
  if (existing && !existing.isFile()) throw new Error(`${target} must be a regular configuration file.`);
  return readShellFile(link ? file : target);
}

async function ensureUserRc(home = os.homedir()) {
  const file = userRc(home), target = userRcTarget(home);
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const link = await stat(file);
  await readUserRc(home);
  if (link && !link.isSymbolicLink()) {
    if (!link.isFile()) throw new Error(`Choose a regular config file for ${file}.`);
    try { await fs.link(file, target); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const other = await stat(target);
      if (!other?.isFile() || other.ino !== link.ino || other.dev !== link.dev)
        throw new Error(`Both ${file} and ${target} contain configuration.`);
    }
    const staging = await fs.mkdtemp(path.join(home, '.yhwh-rc-'));
    try {
      const replacement = path.join(staging, 'rc');
      await fs.symlink(target, replacement);
      const current = await stat(file);
      if (!current?.isFile() || current.ino !== link.ino || current.dev !== link.dev)
        throw new Error(`${file} changed on disk. Reload it and try again.`);
      await fs.rename(replacement, file);
    } finally { await fs.rm(staging, { recursive: true, force: true }); }
  }
  if (!await stat(target)) {
    const legacy = legacyConfig(home);
    const source = await readShellFile(legacy);
    const origin = path.dirname(path.resolve(legacy));
    const imported = source && !/[\r\n]/.test(origin) ? `# yhwh-origin: ${origin}\n${scopedBlock(source)}` : '';
    await fs.writeFile(target, imported, { flag: 'wx', mode: 0o600 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
  }
  if (!link) await fs.symlink(target, file).catch(async error => {
    if (error.code !== 'EEXIST' || !(await stat(file))?.isSymbolicLink() || path.resolve(home, await fs.readlink(file)) !== target) throw error;
  });
  await readUserRc(home);
  return file;
}

async function changeUserRc(change, home = os.homedir()) {
  const file = await ensureUserRc(home);
  await changeShellFile(file, source => {
    const header = originHeader.exec(source)?.[0] || '';
    return change(legacyScopes(source) ? header + scopedBlock(source.slice(header.length)) : source);
  });
  return file;
}

function keySource(source, legacy) {
  if (source.split(/\r?\n/).includes(importedKeys)) return source;
  return [legacy, source].filter(Boolean).join('\n');
}

function adoptLegacyKeys(source, legacy) {
  const bindings = parseBindings(legacy || '', '.bshrc');
  if (!bindings.length || source.split(/\r?\n/).includes(importedKeys)) return source;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = bindings.map(({ combo, command, kind, when }) => `# yhwh-key ${combo} ${kind === 'disabled' ? 'off' : command}${when ? ' ' + when : ''}`);
  const header = originHeader.exec(source)?.[0] || '';
  return header + [importedKeys, ...lines, source.slice(header.length)].join(newline);
}

module.exports = { userRc, userRcTarget, legacyShellRc, readUserRc, ensureUserRc, changeUserRc, rcParts, scopedBlock, keySource, adoptLegacyKeys };
