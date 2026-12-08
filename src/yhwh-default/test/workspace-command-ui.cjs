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
  const life = path.join(home, 'life-files');
  let app;
  try {
    await Promise.all([fs.mkdir(working), fs.mkdir(place), fs.mkdir(life)]);
    await Promise.all(['bin', 'lib', 'etc'].map(name => fs.mkdir(path.join(place, name))));
    await Promise.all(['diary', 'photos'].map(name => fs.mkdir(path.join(life, name))));
    await fs.writeFile(path.join(home, '.bashrc'), "declare -A dirs=([life]='~/life-files')\n");
    const manuals = path.join(home, '.global', 'etc', 'man', 'man1');
    await fs.mkdir(manuals, { recursive: true });
    await fs.writeFile(path.join(manuals, 'manual-fixture.1'), '.TH MANUAL-FIXTURE 1\n.SH NAME\nmanual-fixture \\- Local manual fixture\n');
    await Promise.all(Array.from({ length: 80 }, (_, index) => fs.writeFile(path.join(life, `page-${String(index).padStart(2, '0')}.txt`), 'fixture\n')));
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
    await page.waitForFunction(() => window.YHWH?.commands.get('slash-commands')?.name === 'Shell prompt');
    await page.evaluate(place => window.yhwh.call('prefix:set', window.YHWH.active().id, place, true), place);
    await page.evaluate(() => window.YHWH.run('focus-document'));
    const command = page.getByRole('combobox', { name: 'Workspace command' });
    const output = page.getByRole('region', { name: 'Standard output' });
    const dock = page.locator('#documents .workspace-command-surface[data-docked]');

    await page.keyboard.press('Control+p');
    await page.getByRole('heading', { name: 'App actions', exact: true }).waitFor();
    const actionIndex = () => page.evaluate(() => [...document.querySelectorAll('#palette-results button')].indexOf(document.activeElement));
    await page.keyboard.press('PageDown');
    const laterAction = await actionIndex();
    assert.ok(laterAction > 1);
    await page.keyboard.press('PageUp');
    assert.ok(await actionIndex() < laterAction);
    await page.locator('#dialog [data-close]').click();
    assert.equal(await page.locator('.ribbon [data-command="toggle-terminal"]').textContent(), 'sh');
    assert.equal(await page.locator('.ribbon [data-command="toggle-files"]').textContent(), 'ls');
    const rail = page.getByRole('navigation', { name: 'Tools', exact: true });
    assert.equal(await rail.locator(':is([data-command="ask"], [data-command="margins"], [data-command="inbox"], [data-command="focus-document"])').count(), 0);
    assert.equal(await page.locator('.titlebar [data-command="inbox"]').count(), 1);
    const typeSize = button => button.evaluate(element => getComputedStyle(element).fontSize);
    assert.equal(await typeSize(rail.locator('[data-command="toggle-terminal"]')), await typeSize(rail.locator('[data-command="grep"]')));

    await rail.getByRole('button', { name: 'Manuals' }).click();
    const manualDialog = page.getByRole('dialog', { name: 'Manuals' });
    const manualSearch = manualDialog.getByRole('combobox', { name: 'Search manuals' });
    await manualSearch.fill('named directories');
    await manualSearch.press('Enter');
    await manualDialog.getByText('Type c followed by a place name', { exact: false }).waitFor();
    await manualDialog.getByRole('button', { name: 'Results' }).click();
    await manualSearch.fill('manual-fixture');
    const localManual = manualDialog.getByRole('option', { name: /manual-fixture\(1\).*~\/\.global\/etc\/man/ });
    await localManual.waitFor();
    await localManual.click();
    await manualDialog.getByText('Local manual fixture', { exact: false }).waitFor();
    await manualDialog.getByRole('button', { name: 'Close manuals' }).click();

    const cd = page.locator('.ribbon').getByRole('button', { name: 'Change directory' });
    assert.equal(await cd.evaluate(button => button.nextElementSibling.dataset.command), 'grep');
    await cd.click();
    assert.equal(await command.inputValue(), 'c ');
    await command.press('Escape');
    await page.waitForFunction(async () => {
      const names = await window.yhwh.call('shell:prefix', window.YHWH.active().id, 'locations');
      return Object.hasOwn(names, 'life');
    });
    await page.keyboard.press('c');
    await dock.waitFor();
    await command.pressSequentially(' lif');
    await command.press('Tab');
    await page.waitForFunction(() => document.querySelector('.workspace-command-input input')?.value === 'c life');
    assert.equal(await command.evaluate(input => input === document.activeElement), true);
    await dock.getByRole('option', { name: /^life ~\/life-files$/ }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), 'c life/');
    await dock.getByRole('option', { name: /^diary / }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), 'c life/');
    await command.fill('c life');
    await command.press('Enter');
    await page.waitForFunction(({ life, working }) => window.YHWH.active().cwd === life && window.YHWH.active().anchor === working, { life, working });
    await page.evaluate(() => window.yhwh.call('terminal:run', window.YHWH.active().id, 'printf "\\nNAMED_CWD:%s\\n" "$PWD"'));
    await page.waitForFunction(life => {
      const buffer = window.YHWH.active().terminal.buffer.active;
      return Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index)?.translateToString(true)).includes('NAMED_CWD:' + life);
    }, life);

    await page.evaluate(() => window.YHWH.run('focus-files'));
    const fileIndex = () => page.evaluate(() => [...document.querySelectorAll('#file-list [data-path]')].findIndex(row => row.dataset.path === window.YHWH.active().fileCursor));
    await page.keyboard.press('ArrowDown');
    const firstFile = await fileIndex();
    await page.keyboard.press('PageDown');
    const laterFile = await fileIndex();
    assert.ok(laterFile > firstFile + 1);
    await page.keyboard.press('PageUp');
    assert.ok(await fileIndex() < laterFile);
    await page.evaluate(dir => window.YHWH.navigate(dir), working);
    await page.evaluate(() => window.YHWH.run('focus-document'));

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

    await command.fill("for ((i=0; i<160; i++)); do printf 'line %d\\n' \"$i\"; done");
    await command.press('Enter');
    await output.getByText(/line 159/).waitFor();
    assert.equal(await output.evaluate(area => document.activeElement === area && area.scrollTop === 0), true);
    await page.keyboard.press('PageDown');
    assert.ok(await output.evaluate(area => area.scrollTop > 0));
    await page.keyboard.press('PageUp');
    assert.equal(await output.evaluate(area => area.scrollTop), 0);
    await page.keyboard.press('Escape');
    assert.equal(await command.evaluate(input => input === document.activeElement), true);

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

    await command.fill('/find');
    await command.press('Enter');
    const match = dock.getByRole('option', { name: /command-fixture.txt/ });
    await match.waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().file), null);
    await match.click();
    await page.waitForFunction(note => window.YHWH.active().file?.path === note, note);
    await page.keyboard.press('Control+Slash');
    const dropdown = page.getByRole('dialog', { name: 'Shell prompt' });
    await dropdown.waitFor();
    await dropdown.getByRole('option', { name: /\/find/ }).waitFor();
    await command.press('Escape');
    await dropdown.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'command-fixture.txt');
    console.log(`✓ ${interfaceName}: app actions, c completion and shell cwd, paging, /find defaults, @ places, aliases, and streaming output`);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  for (const variant of ['default', 'three']) await verify(variant);
})().catch(error => { console.error(error); process.exitCode = 1; });
