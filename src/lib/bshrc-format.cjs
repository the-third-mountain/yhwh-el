const { canonical } = require('./key-names.cjs');

const bindingScopes = ['files', 'editor', 'terminal', 'video'];
const declaration = new RegExp(String.raw`^\s*(\S+)\s+([a-z0-9][a-z0-9-]*)(?:\s+(${bindingScopes.join('|')}))?\s*$`);
const directive = /^\s*#\s*yhwh-key\s+(.+)$/;
const arrayStart = /^\s*(?:export[ \t]+|declare[ \t]+-a[ \t]+)?yhwh_keys=\(\s*(?:#.*)?$/;
const arrayRow = /^\s*(?:'([^']*)'|"([^"`$\\]*)")\s*(?:#.*)?$/;
const commandSource = (command, when = '') => `// command: ${command}\n${when ? `// when: ${when}\n` : ''}export default api => api.run('${command}');\n`;

function readDeclaration(text) {
  const parts = declaration.exec(text);
  if (!parts) return null;
  try { return [canonical(parts[1].replaceAll('+', '/')), parts[2], parts[3] || '']; }
  catch { return null; }
}

function* bindingLines(text, { arrays = true } = {}) {
  let inArray = false;
  for (const line of text.split(/(?<=\n)/)) {
    const part = line.trim();
    const comment = directive.exec(part);
    let fields = comment ? readDeclaration(comment[1]) : null;
    if (!comment && arrays) {
      if (inArray) {
        if (part.startsWith(')')) inArray = false;
        else {
          const row = arrayRow.exec(part);
          if (row) fields = readDeclaration(row[1] ?? row[2]);
        }
      } else if (arrayStart.test(part)) inArray = true;
    }
    yield [line, fields];
  }
}

function binding([combo, command, when], filename) {
  const disabled = command === 'off';
  return { combo, filename, kind: disabled ? 'disabled' : 'js',
    source: disabled ? '' : commandSource(command, when), command: disabled ? '' : command, when,
    prefix: filename.replace(/[/\\][^/\\]+$/, '') || '/', bshrc: true };
}

function parseBindings(text, filename, options) {
  const bindings = new Map();
  for (const [, fields] of bindingLines(text, options)) {
    if (!fields) continue;
    const entry = binding(fields, filename);
    bindings.set(entry.combo, entry);
  }
  return [...bindings.values()];
}

function parseShellBindings(rows, filename) {
  return rows.flatMap(row => {
    const fields = readDeclaration(row);
    return fields ? [binding(fields, filename)] : [];
  });
}

function updateBinding(text, value, action, command, when = '') {
  const combo = canonical(value);
  if (!['bind', 'disable', 'reset'].includes(action) ||
      (action === 'bind' && (!/^[a-z0-9][a-z0-9-]*$/.test(command) || command === 'off')) ||
      (when !== '' && !bindingScopes.includes(when))) throw new Error('Invalid binding action.');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  let output = [...bindingLines(text)].filter(([, fields]) => fields?.[0] !== combo).map(([line]) => line).join('');
  if (action === 'reset') return output;
  if (output && !output.endsWith('\n')) output += newline;
  const binding = [action === 'disable' ? 'off' : command, when].filter(Boolean).join(' ');
  return output + `# yhwh-key ${combo} ${binding}${newline}`;
}

const aliasName = /^[a-zA-Z_][a-zA-Z0-9_.-]*$/;
const aliasLine = /^alias ([a-zA-Z_][a-zA-Z0-9_.-]*)=\$'.*' # yhwh-alias\s*$/;
const aliasNames = text => text.split('\n').flatMap(line => aliasLine.exec(line)?.[1] || []);

function updateAlias(text, name, source) {
  if (typeof name !== 'string' || !aliasName.test(name)) throw new Error('Use a shell name such as today or git-status.');
  if (typeof source !== 'string' || !source.trim() || source.includes('\0') || source.length > 16000) {
    throw new Error('Enter a shell command up to 16 KB.');
  }
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  let updated = text.split(/(?<=\n)/).filter(line => aliasLine.exec(line.trimEnd())?.[1] !== name).join('');
  if (updated && !updated.endsWith('\n')) updated += newline;
  const script = source.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\r', '\\r').replaceAll('\n', '\\n');
  return `${updated}alias ${name}=$'${script}' # yhwh-alias${newline}`;
}

module.exports = { bindingScopes, commandSource, parseBindings, parseShellBindings, updateBinding, aliasNames, updateAlias };
