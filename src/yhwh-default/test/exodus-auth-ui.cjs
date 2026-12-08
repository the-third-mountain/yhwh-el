// Run with src/tools/default/headless.cjs. The test never calls real sudo authentication.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-exodus-ui-'));
  let app;
  try {
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '1',
      YHWH_TAB_ANCHOR: '' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', home], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.commands.has('mount-directory'));
    const button = label => page.getByRole('button', { name: label, exact: true });
    await button('/mnt').click();
    await page.getByRole('status').filter({ hasText: 'Permission denied' }).waitFor();
    assert.equal(await button('/mnt/sinai').count(), 0);
    if (!await page.evaluate(async () => (await window.yhwh.call('bootstrap')).exodusSudo)) {
      console.log('✓ Exodus mount locking verified. System sudo unavailable for the authorization UI fixture.');
      return;
    }

    await app.evaluate(({ ipcMain }) => {
      globalThis.authRequests = [];
      globalThis.authState = 'idle';
      ipcMain.removeHandler('shell:exodus');
      ipcMain.handle('shell:exodus', (_event, id, action) => {
        globalThis.authRequests.push({ id, action });
        if (action === 'authenticate') globalThis.authState = 'pending';
        if (action === 'revoke') globalThis.authState = 'idle';
        return { state: globalThis.authState };
      });
    });
    const chooseLevel = async value => {
      await page.locator('#mode-name').click();
      await page.locator(`[data-energy="${value}"]`).click();
    };
    await chooseLevel(120);
    await page.locator('.welcome:visible').getByText(/No Other ΓoꞀs Before Me, No Mo!/).waitFor();
    assert.doesNotMatch(await page.locator('.welcome:visible').innerText(), /That eye is Pharaoh’s, Mo\./);
    await page.locator('#terminal-panel').waitFor();
    await page.getByRole('status').filter({ hasText: 'Authorize Exodus in /dev/tty' }).waitFor();
    await button('/mnt').waitFor();
    const id = await page.evaluate(() => window.YHWH.active().id);
    assert.deepEqual(await app.evaluate(() => globalThis.authRequests), [{ id, action: 'authenticate' }]);
    await app.evaluate(({ BrowserWindow }, id) => {
      globalThis.authState = 'ready';
      BrowserWindow.getAllWindows()[0].webContents.send('exodus:state', { id, state: 'ready' });
    }, id);
    await button('/mnt/sinai').click();
    await page.getByRole('heading', { name: 'Help from a higher power', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await chooseLevel(100);
    await button('/mnt').waitFor();
    assert.deepEqual(await app.evaluate(() => globalThis.authRequests), [
      { id, action: 'authenticate' }, { id, action: 'status' }, { id, action: 'revoke' },
    ]);
    console.log('✓ Exodus requests terminal authorization, gates /mnt/sinai and revokes when the level is lowered.');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
