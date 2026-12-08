const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const worlds = require('./worlds.cjs');
const { grepRequest, findGrepCandidates } = require('../../lib/grep-search.mjs');

const exec = promisify(execFile);
const batchSize = 32;
const resultLimit = 500;
const byteLimit = 64 * 1024 * 1024;
const outputLimit = 4 * 1024 * 1024;
const inside = (root, filename) => {
  const relative = path.relative(root, filename);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

async function grepEngine(signal) {
  for (const [command, args, engine] of [['rg', ['--pcre2-version'], 'rg -P'], ['grep', ['--version'], 'grep -P'], ['ggrep', ['--version'], 'ggrep -P']]) {
    const result = await exec(command, args, { timeout: 3000, signal, windowsHide: true }).catch(() => null);
    if (signal.aborted) return null;
    if (result && (command === 'rg' || result.stdout.includes('GNU grep'))) return { command, engine };
  }
  throw new Error('Install ripgrep with PCRE2 support (rg -P) or GNU grep (grep -P) to search on this host.');
}

function filterOutput({ command, input, args, parse, state, signal, cwd }) {
  if (signal.aborted) return;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    const stop = () => child.kill('SIGKILL');
    signal.addEventListener('abort', stop, { once: true });
    let remaining = Buffer.alloc(0), stderr = '', outputSize = 0, parseError;
    child.stdout.on('data', chunk => {
      if (state.truncated || parseError) return;
      outputSize += chunk.length;
      if (outputSize > outputLimit) { state.truncated = true; stop(); return; }
      try {
        remaining = parse(Buffer.concat([remaining, chunk]));
        if (state.truncated) stop();
      } catch (error) { parseError = error; stop(); }
    });
    child.stderr.on('data', chunk => { if (stderr.length < 4096) stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => {
      signal.removeEventListener('abort', stop);
      if (signal.aborted || state.truncated) return resolve();
      if (parseError) return reject(parseError);
      if (code === 0 || code === 1) return resolve(); // no matches is a valid result
      if (code === 2 && !stderr.trim()) { state.skipped++; return resolve(); }
      reject(new Error(stderr.trim() || `${command} stopped unexpectedly.`));
    });
    if (input != null) {
      child.stdin.on('error', error => { if (error.code !== 'EPIPE') reject(error); });
      child.stdin.end(input);
    }
  });
}

function delimitedRecords(separator, consume, state) {
  return bytes => {
    let start = 0, end;
    while (!state.truncated && (end = bytes.indexOf(separator, start)) !== -1) {
      consume(bytes.toString('utf8', start, end));
      start = end + 1;
    }
    return bytes.subarray(start);
  };
}

function grepRecords(consume, state) {
  return bytes => {
    let start = 0;
    while (!state.truncated) {
      const filenameEnd = bytes.indexOf(0, start);
      const end = filenameEnd < 0 ? -1 : bytes.indexOf(10, filenameEnd + 1);
      if (end < 0) break;
      const lineEnd = bytes.indexOf(58, filenameEnd + 1);
      if (lineEnd !== -1 && lineEnd < end) {
        consume(bytes.toString('utf8', start, filenameEnd), Number(bytes.toString('utf8', filenameEnd + 1, lineEnd)), bytes.toString('utf8', lineEnd + 1, end));
      }
      start = end + 1;
    }
    return bytes.subarray(start);
  };
}

function filterPaths(batch, options, program, state, add, signal) {
  if (!options.pattern) {
    for (const entry of batch) add(entry);
    return;
  }
  const names = new Map(batch.map(entry => {
    const relative = path.relative(options.cwd, entry.logicalPath) || '.';
    return [options.findView && relative !== '.' ? `./${relative.split(path.sep).join('/')}` : relative, entry];
  }));
  const args = program.command === 'rg' ? ['--no-config', '--null-data', '-P'] : ['-zP'];
  if (options.ignoreCase) args.push('-i');
  args.push('-e', options.pattern, '--');
  const input = names.size ? [...names.keys()].join('\0') + '\0' : '';
  const parse = delimitedRecords(0, name => { if (names.has(name)) add(names.get(name)); }, state);
  return filterOutput({ ...program, input, args, parse, state, signal });
}

function filterContents(batch, options, program, state, add, signal) {
  const sources = new Map();
  for (const entry of batch) {
    if (entry.size > byteLimit) { state.skipped++; continue; }
    const aliases = sources.get(entry.source) || [];
    aliases.push(entry);
    sources.set(entry.source, aliases);
  }
  const rg = program.command === 'rg';
  const args = rg ? ['--no-config', '--json', '--crlf', '--no-messages', '--threads', '2', '-P'] : ['-sIHnZP'];
  if (options.ignoreCase) args.push('-i');
  args.push('-e', options.pattern, '--', ...sources.keys());
  const consume = (filename, line, text) => {
    for (const entry of sources.get(filename) || []) add(entry, line, text);
  };
  const jsonText = value => value.text ?? Buffer.from(value.bytes, 'base64').toString('utf8');
  const parse = rg ? delimitedRecords(10, record => {
    const { type, data } = JSON.parse(record);
    if (type === 'match') consume(jsonText(data.path), data.line_number, jsonText(data.lines));
  }, state) : grepRecords(consume, state);
  return filterOutput({ ...program, input: sources.size ? null : '', args, parse, state, signal });
}

async function quickSearch(options, request, signal, progress) {
  const { cwd, mode, ignoreCase, hidden, pattern } = options;
  const args = ['--no-config', '--no-ignore', '--glob', '!.git'];
  if (hidden) args.push('--hidden');
  if (ignoreCase) args.push('--ignore-case');
  const state = { matches: [], skipped: 0, truncated: false };
  let reported = 0, timer;
  const report = () => {
    clearTimeout(timer);
    timer = undefined;
    if (progress && !signal.aborted && reported < state.matches.length) {
      progress(state.matches.slice(reported));
      reported = state.matches.length;
    }
  };
  const add = (filename, line, text) => {
    if (state.matches.length >= resultLimit) { state.truncated = true; return; }
    const match = { path: path.resolve(cwd, filename), directory: false };
    if (line != null) Object.assign(match, { line, text: text.replace(/\r?\n$/, '').slice(0, 1000) });
    state.matches.push(match);
    if (progress && !timer) timer = setTimeout(report, 40);
  };
  let parse;
  if (mode === 'path') {
    args.push('--files', '--null');
    const terms = request.quickPathQuery.trim().toLowerCase().split(/\s+/);
    parse = delimitedRecords(0, name => {
      const haystack = name.toLowerCase();
      let offset = 0;
      for (const term of terms) {
        const index = haystack.indexOf(term, offset);
        if (index === -1) return;
        offset = index + term.length;
      }
      add(name);
    }, state);
  } else {
    args.push('--json', '--line-buffered', '--no-messages', '--threads', '2', '-P', '-e', pattern, '--', '.');
    const jsonText = value => value.text ?? Buffer.from(value.bytes, 'base64').toString('utf8');
    parse = delimitedRecords(10, record => {
      const { type, data } = JSON.parse(record);
      if (type === 'match') add(jsonText(data.path), data.line_number, jsonText(data.lines));
    }, state);
  }
  try { await filterOutput({ command: 'rg', cwd, args, parse, state, signal }); }
  finally { report(); }
  return { ...state, engine: mode === 'path' ? 'rg --files' : 'rg -P' };
}

async function search(focus, request, signal, progress) {
  const options = grepRequest(request, { cwd: focus.cwd, resolve(filename, cwd) {
    const home = os.homedir();
    const absolute = path.resolve(cwd, filename === '~' ? home : filename.startsWith('~/') ? path.join(home, filename.slice(2)) : filename);
    const resolved = worlds.directory(focus, absolute);
    if (focus.worldRoot && !inside(focus.worldRoot, absolute) && resolved === focus.worldRoot &&
        !worlds.searchRoots(focus).some(root => inside(root, absolute))) throw new Error('Choose a path inside the current folder view.');
    return resolved;
  } });
  if (request.stream === true && !focus.worldRoot && options.type === 'file'
      && (options.mode === 'contents' || typeof request.quickPathQuery === 'string')) {
    try { return await quickSearch(options, request, signal, progress); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const state = { matches: [], skipped: 0, truncated: false };
  const program = options.pattern ? await grepEngine(signal) : { engine: 'find' };
  if (!program) return state;
  const roots = await Promise.all(worlds.searchRoots(focus).map(root => fs.realpath(root).catch(() => root)));
  const adapter = {
    basename: path.basename,
    async stat(filename, explicit) {
      const target = await worlds.physical(focus, filename);
      let stat = await fs.lstat(target), source = target;
      const symlink = stat.isSymbolicLink();
      if (symlink || roots.length) {
        source = await fs.realpath(target);
        if (roots.length && !roots.some(root => inside(root, source))) {
          if (explicit) throw new Error('The selected path points outside the current folder view.');
          return null;
        }
        if (symlink) stat = await fs.stat(source);
      }
      if (!stat.isDirectory() && !stat.isFile()) return null;
      return {
        path: stat.isDirectory() ? filename : target, logicalPath: filename, source, directory: stat.isDirectory(), descend: !symlink || explicit,
        size: stat.size, modified: stat.mtimeMs, accessed: stat.atimeMs, created: stat.birthtimeMs || undefined,
      };
    },
    async *list(filename, entry) {
      if (focus.worldRoot && focus.worldName !== 'folder') {
        for (const row of await worlds.list({ ...focus, cwd: filename }, true)) yield path.join(filename, row.name);
        return;
      }
      for await (const item of await fs.opendir(entry.source)) yield path.join(filename, item.name);
    },
  };
  const add = (entry, line, text) => {
    if (state.matches.length >= resultLimit) { state.truncated = true; return; }
    const match = { path: entry.path, directory: entry.directory };
    if (options.findView) Object.assign(match, { relative: path.relative(options.cwd, entry.logicalPath), size: entry.size, modified: entry.modified });
    if (line != null) Object.assign(match, { line, text: text.replace(/\r?\n$/, '').slice(0, 1000) });
    state.matches.push(match);
  };
  const candidates = await findGrepCandidates(options, adapter, state, signal, 100_000);
  const filter = options.mode === 'contents' ? filterContents : filterPaths;
  let batch = [], searched = false, reported = 0;
  const report = () => {
    if (progress && !signal.aborted && reported < state.matches.length) {
      progress(state.matches.slice(reported));
      reported = state.matches.length;
    }
  };
  for await (const entry of candidates) {
    batch.push(entry);
    if (batch.length >= batchSize) {
      await filter(batch, options, program, state, add, signal);
      report();
      searched = true;
      batch = [];
    }
  }
  if (!signal.aborted && !state.truncated && (batch.length || !searched)) await filter(batch, options, program, state, add, signal);
  report();
  const { scanLimitReached, ...result } = state;
  return { ...result, truncated: result.truncated || scanLimitReached, engine: program.engine };
}

module.exports = { search };
