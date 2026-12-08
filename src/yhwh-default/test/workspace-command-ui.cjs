// Run with src/tools/default/headless.cjs. Both desktop interfaces use the same command surface.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify(interfaceName) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-commands-'));
  const working = path.join(home, 'work');
  const place = path.join(home, 'code-place');
  let app;
  try {
    await Promise.all([fs.mkdir(working), fs.mkdir(place)]);
    await Promise.all(['bin', 'lib', 'etc'].map(name => fs.mkdir(path.join(place, name))));
    const note = path.join(place, 'command-fixture.txt');
    await fs.writeFile(note, 'contents stay in the editor\n');
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_TAB_ANCHOR: '', yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', working], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.commands.get('slash-commands')?.name === 'Workspace commands');
    await page.evaluate(place => window.yhwh.call('prefix:set', window.YHWH.active().id, place, true), place);
    await page.evaluate(() => window.YHWH.run('focus-document'));
    const command = page.getByRole('combobox', { name: 'Workspace command' });
    const output = page.getByRole('region', { name: 'Standard output' });
    const dock = page.locator('#documents .workspace-command-surface[data-docked]');
    await page.keyboard.press('g');
    await dock.waitFor();
    assert.equal(await command.inputValue(), 'g');
    if (interfaceName === 'three') assert.equal(await dock.getAttribute('data-mist'), '');
    await command.pressSequentially('re');
    await page.getByRole('option', { name: /grep/ }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), 'grep ');

    await command.fill("printf 'first\\n'; sleep 1.5; printf 'second\\n' >&2");
    await command.press('Enter');
    await output.getByText('first', { exact: true }).waitFor();
    assert.equal(await output.getByText('second', { exact: true }).count(), 0);
    await output.locator('.stderr', { hasText: 'second' }).waitFor();
    assert.equal(await page.locator('#terminal-panel').isVisible(), false);

    await command.fill("printf 'waiting\\n'; sleep 20; printf 'escaped\\n'");
    await command.press('Enter');
    await output.getByText('waiting').waitFor();
    await command.fill('/stop');
    await page.getByRole('option', { name: /\/stop/ }).click();
    await dock.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
    assert.doesNotMatch(await output.locator('pre').textContent(), /escaped/);

    await command.fill('@cod');
    await page.getByRole('option', { name: /@code-place/ }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), '@code-place');
    await page.getByRole('option', { name: /@code-place/ }).waitFor();
    await command.press('Enter');
    await page.waitForFunction(place => window.YHWH.active().cwd === place && window.YHWH.active().anchor === place, place);
    await page.evaluate(dir => window.YHWH.navigate(dir), working);
    await command.fill('@');
    await command.press('Enter');
    await page.waitForFunction(dir => window.YHWH.active().cwd === dir, place);

    await command.press('Escape');
    await page.keyboard.press('Shift+Equal');
    await page.getByLabel('Name', { exact: true }).fill('quick-hello');
    await page.getByLabel('Shell command', { exact: true }).fill("printf '%s\\n' 'from my alias'");
    await page.getByRole('button', { name: 'Save alias', exact: true }).click();
    await dock.getByRole('status').filter({ hasText: 'Saved quick-hello' }).waitFor();
    await command.press('Enter');
    await output.getByText('from my alias', { exact: true }).waitFor();
    assert.match(await fs.readFile(path.join(home, '.bshrc'), 'utf8'), /^alias quick-hello=.*# yhwh-alias$/m);

    await command.fill('/find command-fixture');
    await command.press('Enter');
    const match = dock.getByRole('option', { name: /command-fixture.txt/ });
    await match.waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().file), null);
    await match.click();
    await page.waitForFunction(note => window.YHWH.active().file?.path === note, note);
    await page.keyboard.press('Control+Slash');
    const dropdown = page.getByRole('dialog', { name: 'Workspace commands' });
    await dropdown.waitFor();
    await dropdown.getByRole('option', { name: /\/find/ }).waitFor();
    await command.press('Escape');
    await dropdown.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'command-fixture.txt');
    console.log(`✓ ${interfaceName}: command completion, streamed output, cancellation, @ places, aliases, and over-file dropdown`);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  for (const variant of ['default', 'three']) await verify(variant);
})().catch(error => { console.error(error); process.exitCode = 1; });
