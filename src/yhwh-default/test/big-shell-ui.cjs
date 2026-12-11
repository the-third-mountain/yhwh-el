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
    await fs.writeFile(path.join(home, '.bashrc'), "PS1='GLASS_TEST> '\n");
    const rootBashrc = path.join(home, 'root-bashrc');
    await fs.writeFile(rootBashrc, '');
    const agent = path.join(home, 'codex');
    await fs.writeFile(agent, `#!/usr/bin/env node
const readline = require('node:readline');
console.log('LLM fixture ready');
readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  .on('line', line => console.log('LLM got ' + line));
`, { mode: 0o755 });
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      PREFIX: path.join(home, '.global'), PREFIX_FILE: path.join(home, 'prefixes'),
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: rootBashrc,
      YHWH_TAB_ANCHOR: '', YHWH_CODEX: agent, yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'PREFIXES', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', work], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => window.YHWH?.workspaceShellInput && window.YHWH.definitionFiles);
    const tools = page.getByRole('navigation', { name: 'Shell tools' });
    assert.deepEqual(await tools.getByRole('button').allTextContents(), ['bin', 'sh', '#!']);
    const sh = tools.getByRole('button', { name: 'sh', exact: true });
    const glass = page.locator('#terminal-glass');
    const lower = page.locator('#terminal-panel');
    const input = pane => pane.locator('.xterm-helper-textarea');
    const rows = pane => pane.locator('.xterm-rows:visible');
    const line = (pane, value) => rows(pane).getByText(value, { exact: true });
    const background = surface => surface.evaluate(element => getComputedStyle(element).backgroundColor);
    const transparent = 'rgba(0, 0, 0, 0)';
    const shell = async (pane, source) => {
      await input(pane).focus();
      await page.keyboard.type(source);
      await page.keyboard.press('Enter');
    };
    const ttyId = () => page.evaluate(() => window.YHWH.active().terminals[0]?.id);
    await sh.click();
    await glass.waitFor();
    assert.equal(await lower.isVisible(), false);
    assert.equal(await background(glass), transparent);
    assert.equal(await background(glass.locator('.xterm')), transparent);
    assert.equal(await background(glass.locator('.xterm-scrollable-element')), transparent);
    await input(glass).and(page.locator(':focus')).waitFor({ state: 'attached' });
    const terminalId = await ttyId();
    assert.ok(terminalId);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await glass.getAttribute('data-mist'), null);
    await page.keyboard.type('l');
    assert.equal(await glass.getAttribute('data-mist'), '');
    assert.equal(await glass.evaluate(element => getComputedStyle(element, '::after').animationName), 'workspace-command-mist');
    await shell(glass, 'ive_value=shared; cd "folder with spaces"; printf "TTY_%s\\nPS1_<%s>\\n" "$live_value" "$PS1"');
    await line(glass, 'TTY_shared').waitFor();
    await line(glass, 'PS1_<>').waitFor();
    await page.waitForFunction(folder => window.YHWH.active().cwd === folder, folder);
    await page.waitForFunction(filename => Boolean(document.querySelector(`[data-path="${CSS.escape(filename)}"]`)), path.join(folder, 'fixture.txt'));
    await page.keyboard.press('Control+g');
    await glass.waitFor({ state: 'hidden' });
    assert.equal(await lower.isVisible(), false);
    await page.keyboard.press('Control+g');
    await line(glass, 'TTY_shared').waitFor();
    assert.equal(await ttyId(), terminalId);

    await page.evaluate(() => window.YHWH.run('terminal-bottom'));
    await lower.waitFor();
    const tty = lower.locator('#terminals');
    assert.notEqual(await background(tty.locator('.xterm-scrollable-element')), transparent);
    await line(tty, 'TTY_shared').waitFor();
    await line(glass, 'TTY_shared').waitFor();
    assert.equal(await ttyId(), terminalId);
    assert.ok((await line(glass, 'TTY_shared').boundingBox()).height > (await line(tty, 'TTY_shared').boundingBox()).height * 1.5);
    const assertAboveTerminal = async () => {
      const upper = await glass.boundingBox();
      const bottom = await lower.boundingBox();
      const workspace = await page.locator('#reading-stack').boundingBox();
      assert.deepEqual(upper, workspace);
      assert.ok(upper.y + upper.height <= bottom.y + 1);
      return upper.height;
    };
    const height = await assertAboveTerminal();
    await page.keyboard.press('Alt+Shift+k');
    assert.ok(await assertAboveTerminal() < height);

    await shell(tty, 'printf "LOWER_%s\\n" "$live_value"');
    await line(tty, 'LOWER_shared').waitFor();
    // Each repaint replaces the projection's rows. Read both bounds in the same frame.
    await page.waitForFunction(text => {
      const projection = document.querySelector('#terminal-glass');
      const line = [...projection.querySelectorAll('.xterm-rows > div')].find(row => row.textContent.trim() === text);
      if (!line) return false;
      const bounds = line.getBoundingClientRect(), viewport = projection.getBoundingClientRect();
      return bounds.height > 0 && bounds.top >= viewport.top && bounds.bottom <= viewport.bottom + 1;
    }, 'LOWER_shared');
    await sh.focus();
    await glass.locator('.terminal-glass-viewport').click({ position: { x: 15, y: 15 } });
    await input(tty).and(page.locator(':focus')).waitFor({ state: 'attached' });
    await page.keyboard.type('printf "UPPER_%s\\n" "$live_value"');
    await page.keyboard.press('Enter');
    await line(tty, 'UPPER_shared').waitFor();
    await line(glass, 'UPPER_shared').waitFor();

    const modes = page.getByRole('combobox', { name: 'Choose terminal interface' });
    await modes.selectOption('eternal');
    const llm = lower.locator('#terminal-eternal');
    await line(llm, 'LLM fixture ready').waitFor();
    await line(glass, 'LLM fixture ready').waitFor();
    assert.doesNotMatch(await rows(glass).textContent(), /UPPER_shared/);
    const llmId = await page.evaluate(() => window.YHWH.active().eternalSession.id);
    await shell(llm, 'shared mode');
    await line(glass, 'LLM got shared mode').waitFor();
    await page.keyboard.press('Control+g');
    await glass.waitFor({ state: 'hidden' });
    await line(llm, 'LLM got shared mode').waitFor();
    await sh.click();
    await line(glass, 'LLM got shared mode').waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().eternalSession.id), llmId);
    await page.evaluate(() => window.YHWH.run('toggle-terminal'));
    await input(glass).and(page.locator(':focus')).waitFor({ state: 'attached' });
    await page.keyboard.press('/');
    const prompt = page.getByRole('combobox', { name: 'Workspace command' });
    await prompt.pressSequentially('status');
    await prompt.press('Enter');
    await line(glass, 'LLM got /status').waitFor();
    await page.evaluate(() => window.YHWH.run('toggle-terminal'));
    await line(llm, 'LLM got /status').waitFor();
    await modes.selectOption('terminal');
    await line(glass, 'UPPER_shared').waitFor();
    assert.equal(await ttyId(), terminalId);

    await lower.getByRole('button', { name: 'Hide terminal', exact: true }).click();
    await lower.waitFor({ state: 'hidden' });
    await line(glass, 'UPPER_shared').waitFor();
    await shell(glass, 'printf "COLLAPSED_%s\\n" "$live_value"');
    await page.evaluate(() => window.YHWH.run('terminal-bottom'));
    await line(tty, 'COLLAPSED_shared').waitFor();
    await line(glass, 'COLLAPSED_shared').waitFor();
    assert.equal(await ttyId(), terminalId);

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
    await sh.click();
    await glass.waitFor({ state: 'hidden' });
    assert.equal(await ttyId(), terminalId);
    await shell(tty, 'printf "DOCK_%s\\n" "$live_value"');
    await line(tty, 'DOCK_shared').waitFor();
    await rows(tty).getByText('GLASS_TEST>', { exact: true }).waitFor();

    await page.evaluate(() => window.YHWH.run('new-tab'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('p');
    await input(glass).and(page.locator(':focus')).waitFor({ state: 'attached' });
    assert.equal(await glass.getAttribute('data-typing'), '');
    assert.equal(await glass.getAttribute('data-mist'), null);
    assert.equal(await glass.evaluate(element => getComputedStyle(element, '::after').animationName), 'none');
    await shell(glass, 'rintf "FIRST_%s\\n" key');
    await line(glass, 'FIRST_key').waitFor();
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  await verify('default');
  await verify('three');
  console.log('The glass view shares the desktop TTY and LLM sessions in El and Three.');
})().catch(error => { console.error(error); process.exitCode = 1; });
