const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify(interfaceName) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-big-shell-'));
  const work = path.join(home, 'work'), folder = path.join(work, 'folder with spaces');
  let app;
  try {
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'fixture.txt'), 'file visible in Files\n');
    const rootBashrc = path.join(home, 'root-bashrc');
    await fs.writeFile(rootBashrc, '');
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      PREFIX: path.join(home, '.global'), PREFIX_FILE: path.join(home, 'prefixes'),
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: rootBashrc,
      YHWH_TAB_ANCHOR: '', yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'PREFIXES', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', work], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.workspaceShellInput && window.YHWH.definitionFiles);
    const tools = page.getByRole('navigation', { name: 'Shell tools' });
    assert.deepEqual(await tools.getByRole('button').allTextContents(), ['bin', 'sh', '#!']);
    await tools.getByRole('button', { name: 'sh', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Big Shell' });
    await input.waitFor();
    const dock = page.locator('.workspace-command-surface[data-docked][data-live]');
    assert.equal(await dock.evaluate(surface => getComputedStyle(surface).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.ok(await input.evaluate(field => parseFloat(getComputedStyle(field).fontSize) >= 28));
    const shell = async source => {
      await input.fill(source);
      await input.press('Enter');
    };
    const output = page.getByRole('region', { name: 'Standard output' });
    const terminalId = await page.evaluate(() => window.YHWH.active().terminals[0]?.id);
    await shell('live_value="same     shell"\ncd "folder with spaces"\nprintf "<%s>\\n" "$live_value"');
    await output.getByText('<same     shell>', { exact: false }).waitFor();
    await page.waitForFunction(folder => window.YHWH.active().cwd === folder, folder);
    await page.waitForFunction(filename => Boolean(document.querySelector(`[data-path="${CSS.escape(filename)}"]`)), path.join(folder, 'fixture.txt'));
    if (terminalId) assert.equal(await page.evaluate(() => window.YHWH.active().terminals[0].id), terminalId);

    await page.evaluate(() => {
      const { id } = window.YHWH.active().terminals[0];
      window.yhwh.terminal('write', { id, data: 'live_value+=":tty"\r' });
    });
    await shell('printf "<%s>\\n" "$live_value"');
    await output.getByText('<same     shell:tty>', { exact: false }).waitFor();
    assert.doesNotMatch(await output.textContent(), /yhwh-command|__yhwh_at/);

    await tools.getByRole('button', { name: '#!', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Define an executable' });
    await editor.getByLabel('Name').fill('my-action');
    await editor.getByLabel('Contents').fill('#!/usr/bin/env bash\nprintf "action ran\\n"');
    await editor.getByRole('button', { name: 'Create' }).click();
    await editor.waitFor({ state: 'hidden' });
    const prefix = await page.evaluate(() => window.yhwh.call('shell:prefix', window.YHWH.active().id, 'definitions-prefix'));
    await fs.access(path.join(prefix, 'bin', 'my-action'));
    await tools.getByRole('button', { name: 'bin', exact: true }).click();
    const bin = page.locator('#dialog');
    await bin.getByRole('heading', { name: 'Find names in bin' }).waitFor();
    await bin.getByRole('button', { name: 'my-action', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await bin.waitFor({ state: 'hidden' });
    await input.fill('my-ac');
    await page.getByRole('option', { name: 'my-action' }).waitFor();
    await input.press('Tab');
    assert.equal(await input.inputValue(), 'my-action ');
    await input.press('Enter');
    await output.getByText('action ran', { exact: false }).waitFor();
    await shell("printf '\\033[2J'");
    await output.waitFor({ state: 'hidden' });
    await input.press('Escape');
    await page.keyboard.press('p');
    assert.equal(await input.inputValue(), 'p');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  await verify('default');
  await verify('three');
  console.log('Big Shell shares the live desktop shell and its bin in El and Three.');
})().catch(error => { console.error(error); process.exitCode = 1; });
