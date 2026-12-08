// Run with src/tools/default/headless.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-pager-'));
  let app;
  try {
    const place = path.join(home, 'example-place');
    const rootBashrc = path.join(home, 'root-bashrc');
    await fs.mkdir(place);
    await fs.writeFile(path.join(home, '.bashrc'), "declare -A dirs=([example]='~/example-place')\n");
    await fs.writeFile(rootBashrc, '');
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: process.env.YHWH_TEST_INTERFACE || 'el', YHWH_CONFIG_HOME: path.join(home, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(home, 'system'), YHWH_DATA_DIR: path.join(home, 'data'),
      YHWH_THREE_DATA_DIR: path.join(home, 'three'), YHWH_NODE: process.execPath, YHWH_SHELL: 'bash',
      YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: rootBashrc, YHWH_TAB_ANCHOR: '', yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', home], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.commands.has('workspace-shell'));
    await page.evaluate(() => window.YHWH.run('focus-document'));
    await page.getByRole('button', { name: 'Open workspace shell', exact: true }).click();
    const command = page.getByRole('combobox', { name: 'Workspace command' });
    const output = page.getByRole('region', { name: 'Standard output' });
    const hint = page.locator('.workspace-command-hint[role="status"]');
    const expectHint = text => page.waitForFunction(expected =>
      document.querySelector('.workspace-command-hint[role="status"]')?.textContent.includes(expected), text);
    const quiet = async (source, directory) => {
      await command.fill(source);
      await command.press('Enter');
      await page.waitForFunction(expected => window.YHWH.active().cwd === expected
        && document.activeElement?.getAttribute('aria-label') === 'Workspace command'
        && !document.activeElement.value, directory);
      assert.equal(await output.isVisible(), false);
      assert.equal(await hint.textContent(), '');
    };
    await quiet('true', home);
    await quiet('c example', place);
    await quiet('cd', home);
    await quiet('/cd example', place);
    await command.fill('false');
    await command.press('Enter');
    await expectHint('Exited with status 1');

    const source = "printf 'pager line %03d\\n' {1..140}";
    await command.fill(source);
    await command.press('Enter');
    await output.getByText('pager line 140', { exact: false }).waitFor();
    await expectHint('q quits');
    const geometry = () => output.evaluate(element => ({ top: element.scrollTop, page: element.clientHeight,
      bottom: element.scrollHeight - element.clientHeight, focused: document.activeElement === element }));
    const initial = await geometry();
    assert.equal(initial.top, 0);
    assert.equal(initial.focused, true);
    assert.ok(initial.bottom > initial.page);
    const commandTop = (await command.boundingBox()).y;
    await page.keyboard.press('Control+d');
    assert.ok(Math.abs((await geometry()).top - initial.page / 2) <= 1);
    await page.keyboard.press('Control+u');
    assert.equal((await geometry()).top, 0);
    await page.keyboard.press('j');
    assert.ok((await geometry()).top > 0);
    await page.keyboard.press('k');
    assert.equal((await geometry()).top, 0);
    await page.keyboard.press('PageDown');
    assert.ok((await geometry()).top > initial.page / 2);
    await page.keyboard.press('PageUp');
    assert.equal((await geometry()).top, 0);
    await page.keyboard.press('Shift+g');
    assert.ok(Math.abs((await geometry()).top - initial.bottom) <= 1);
    assert.equal((await command.boundingBox()).y, commandTop);
    await page.keyboard.press('g');
    assert.equal((await geometry()).top, 0);

    const commandFocused = () => command.evaluate(element => document.activeElement === element);
    await page.keyboard.press('Enter');
    assert.equal(await commandFocused(), true);
    await output.focus();
    await page.keyboard.press('Escape');
    assert.equal(await commandFocused(), true);
    await output.focus();
    await page.keyboard.press('q');
    await output.waitFor({ state: 'hidden' });
    assert.equal(await commandFocused(), true);
    assert.equal(await command.inputValue(), source);

    await command.press('Enter');
    await output.getByText('pager line 140', { exact: false }).waitFor();
    const files = page.locator('#files');
    const shown = await files.isVisible();
    await page.keyboard.press('Control+l');
    await output.waitFor({ state: 'hidden' });
    assert.equal(await command.inputValue(), '');
    assert.equal(await files.isVisible(), shown);

    const draft = 'echo still typing';
    await command.fill(draft);
    for (const open of [!shown, shown]) {
      await page.keyboard.press('Control+l');
      await files.waitFor({ state: open ? 'visible' : 'hidden' });
      assert.equal(await commandFocused(), true);
      assert.equal(await command.inputValue(), draft);
    }

    await page.evaluate(async () => {
      await window.YHWH.run('focus-files');
      document.querySelector('.workspace-command-input input').focus();
      await window.YHWH.run('maximize');
    });
    await files.waitFor({ state: 'hidden' });
    await command.focus();
    await page.keyboard.press('Control+l');
    await files.waitFor();
    assert.equal(await commandFocused(), true);
    assert.equal(await command.inputValue(), draft);

    const pending = "printf 'waiting for input\\n'; sleep 30";
    await command.fill(pending);
    await command.press('Enter');
    await output.getByText('waiting for input').waitFor();
    await output.evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element.querySelector('pre'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.keyboard.press('Control+c');
    assert.match(await hint.textContent(), /Running/);
    await page.evaluate(() => window.getSelection().removeAllRanges());
    await page.keyboard.press('q');
    await output.waitFor({ state: 'hidden' });
    assert.equal(await command.inputValue(), pending);
    assert.match(await hint.textContent(), /Running.*\/stop/);
    await page.keyboard.press('Control+c');
    await expectHint('Stopped');

    if (process.env.YHWH_VERIFY_SYSTEM_MAN) {
      await command.fill('man man');
      await command.press('Enter');
      await expectHint('q quits');
      assert.match(await output.textContent(), /manual pager/i);
      await page.keyboard.press('Control+d');
      assert.ok((await geometry()).top > 0);
      await page.keyboard.press('q');
      await output.waitFor({ state: 'hidden' });
      assert.equal(await command.inputValue(), 'man man');
    }
  } finally {
    if (app) await app.close();
    await fs.rm(home, { recursive: true, force: true });
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
