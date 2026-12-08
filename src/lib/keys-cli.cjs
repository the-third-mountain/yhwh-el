const { resolveConfig } = require('../yhwh-default/app/config.cjs');
const keys = require('./keys.cjs');
async function main(args) {
  const [command = 'list', value, target] = args;
  if (command === 'rc' || command === 'bshrc') return homeBindings(args.slice(1));
  if (['--help', '-h', 'help'].includes(command)) {
    process.stdout.write('yhwh keys — ordinary files, effective keyboard bindings, one per line\nUsage: yhwh keys [list|paths] [DIRECTORY]\n       yhwh keys cd MODIFIERS [DIRECTORY]\n       yhwh keys rc --help\nColumns: combo, kind, command, focus, source (tab separated).\nUse grep, sort, awk, editors, chmod and symlinks. Empty files disable inherited bindings.\n'); return 0;
  }
  const config = await resolveConfig(command === 'cd' ? target || process.cwd() : value || process.cwd());
  const loaded = await keys.load(config);
  if (command === 'paths') process.stdout.write(loaded.directories.join('\n') + '\n');
  else if (command === 'list') process.stdout.write(keys.listing(loaded.bindings));
  else if (command === 'cd') process.stdout.write(keys.listing(keys.namespace(loaded.bindings, `cd ${value || ''}`).bindings));
  else throw new Error('Use yhwh keys --help.');
  for (const warning of [...config.warnings, ...loaded.warnings]) process.stderr.write(warning + '\n');
  return 0;
}
async function homeBindings(args) {
  const usage = 'Usage: yhwh keys rc list\n       yhwh keys rc bind COMBO COMMAND [files|editor|terminal|video]\n       yhwh keys rc disable COMBO [files|editor|terminal|video]\n       yhwh keys rc reset COMBO';
  const expectedArg = args.at(-1)?.startsWith('--expect=') ? args.pop().slice('--expect='.length) : undefined;
  const [action, combo, command, scope, ...extra] = args;
  if (!action || ['--help', '-h', 'help'].includes(action)) { console.log(usage); return 0; }
  const { userRc, legacyShellRc, readUserRc, changeUserRc, keySource, adoptLegacyKeys } = require('./user-rc.cjs');
  const { readShellFile } = require('./shell-file.cjs');
  const { parseBindings, updateBinding } = require('./bshrc-format.cjs');
  const filename = userRc();
  const legacy = await readShellFile(legacyShellRc()).catch(() => null);
  if (action === 'list' && combo === undefined) {
    console.log(JSON.stringify(parseBindings(keySource(await readUserRc() || '', legacy), filename)));
    return 0;
  }
  if (!combo || extra.length || !['bind', 'disable', 'reset'].includes(action)
      || (action === 'bind' && !command)
      || (action === 'disable' && scope !== undefined)
      || (action === 'reset' && command !== undefined)) throw new Error(usage);
  const when = action === 'disable' ? command : scope;
  const key = require('./key-names.cjs').canonical(combo);
  const expected = expectedArg === undefined ? undefined : JSON.stringify(JSON.parse(expectedArg));
  const original = await readUserRc();
  if (action === 'reset' && original === null && !legacy && (expected === undefined || expected === 'null')) return 0;
  await changeUserRc(source => {
    const binding = parseBindings(keySource(source, legacy), filename).find(item => item.combo === key) ?? null;
    if (expected !== undefined && JSON.stringify(binding) !== expected)
      throw new Error('This binding changed on disk. Reload keys before editing.');
    return updateBinding(adoptLegacyKeys(source, legacy), key, action, command, when);
  });
  return 0;
}

module.exports = { main };
