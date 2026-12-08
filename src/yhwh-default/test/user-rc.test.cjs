const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const exec = require('node:util').promisify(execFile);
const { resolveConfig } = require('../app/config.cjs');
const { ensureUserRc, userRcTarget, changeUserRc, scopedBlock, adoptLegacyKeys } = require('../../lib/user-rc.cjs');
const { readDefinitionPrefix, saveDefinitionPrefix } = require('../../lib/definition-prefix.cjs');
const { updateAlias } = require('../../lib/bshrc-format.cjs');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-user-rc-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const cwd = path.join(home, 'work directory');
  await fs.mkdir(cwd);
  const options = { home, user: path.join(home, 'user-config'), system: path.join(home, 'system'), env: { HOME: home, YHWH_NO_SHELL_RC: '0' } };
  return { home, cwd, options };
}

test('fresh rc is linked and shell startup ignores directory-scoped app settings', async t => {
  const { home, cwd, options } = await fixture(t);
  const filename = await ensureUserRc(home);
  assert.equal(await fs.readlink(filename), userRcTarget(home));
  assert.equal(await fs.readFile(filename, 'utf8'), '');
  const escaped = cwd.replace(/[\\"$`]/g, '\\$&');
  await changeUserRc(() => `export EDITOR=vi\n${scopedBlock(`${escaped}\n    title=working\n    theme=light\n/\n    title=other\n`)}`, home);
  assert.equal((await resolveConfig(cwd, options)).values.title, 'working');
  assert.equal((await resolveConfig(home, options)).values.title, 'other');
  const { stdout, stderr } = await exec('bash', ['--noprofile', '--norc', '-c', '. "$HOME/.rc"; printf "%s:%s" "$EDITOR" "${title-}"'], { env: { ...process.env, HOME: home } });
  assert.equal(stdout, 'vi:');
  assert.equal(stderr, '');
});

test('legacy scope content survives conversion and old shell files stay untouched', async t => {
  const { home, cwd, options } = await fixture(t);
  const legacy = path.join(home, '.bshrc');
  const oldPrefix = path.join(home, 'my prior prefix');
  const oldShell = `export PREFIX='${oldPrefix}' # yhwh-definition-prefix\n# my Bash code\n`;
  const filename = path.join(home, '.rc');
  const authored = `${cwd}\n    title=working\n/\n    title=other\n`;
  await fs.writeFile(legacy, oldShell, { mode: 0o600 });
  await fs.writeFile(filename, authored, { mode: 0o600 });
  assert.equal(await readDefinitionPrefix(home), oldPrefix);
  await ensureUserRc(home);
  assert.equal(await fs.readlink(filename), userRcTarget(home));
  assert.equal(await fs.readFile(filename, 'utf8'), authored);
  assert.equal((await resolveConfig(cwd, options)).values.title, 'working');
  await changeUserRc(source => updateAlias(source, 'hello', 'printf hello'), home);
  const chosen = await saveDefinitionPrefix('~/my new prefix', home);
  assert.equal(await readDefinitionPrefix(home), chosen);
  assert.equal(await fs.readFile(legacy, 'utf8'), oldShell);
  assert.equal((await resolveConfig(cwd, options)).values.title, 'working');
  const { stdout } = await exec('bash', ['--noprofile', '--norc', '-c', 'shopt -s expand_aliases; . "$HOME/.rc"; eval hello; printf " %s" "$PREFIX"'], { env: { ...process.env, HOME: home } });
  assert.equal(stdout, `hello ${chosen}`);
});

test('conflicting or unrelated rc files survive unchanged', async t => {
  const { home } = await fixture(t);
  const filename = path.join(home, '.rc'), target = userRcTarget(home);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(filename, 'export EDITOR=vi\n', { mode: 0o600 });
  await fs.writeFile(target, 'export EDITOR=emacs\n', { mode: 0o600 });
  await assert.rejects(ensureUserRc(home), /Both .* contain configuration/);
  assert.equal(await fs.readFile(filename, 'utf8'), 'export EDITOR=vi\n');
  assert.equal(await fs.readFile(target, 'utf8'), 'export EDITOR=emacs\n');
});


test('migrated legacy keys preserve the origin of imported scoped settings', async t => {
  const { home, cwd, options } = await fixture(t);
  const legacyConfig = path.join(home, '.config/yhwh');
  await fs.mkdir(legacyConfig, { recursive: true });
  await fs.writeFile(path.join(legacyConfig, 'rc'), '/\n    stylesheet=theme.css\n', { mode: 0o600 });
  await changeUserRc(source => adoptLegacyKeys(source, '# yhwh-key ctrl/alt/k hotkeys\n'), home);
  const source = await fs.readFile(path.join(home, '.rc'), 'utf8');
  assert.ok(source.startsWith(`# yhwh-origin: ${legacyConfig}\n`));
  assert.equal((await resolveConfig(cwd, options)).values.stylesheet, path.join(legacyConfig, 'theme.css'));
});
