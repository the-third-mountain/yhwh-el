// Run with src/tools/default/headless.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { quote } = require('../../lib/shell.cjs');

async function verify(interfaceName) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-history-'));
  const start = path.join(home, 'start');
  const first = path.join(start, 'first');
  const second = path.join(home, 'second');
  const next = path.join(second, 'next');
  const branch = path.join(second, 'branch');
  const shell = path.join(home, 'shell folder');
  const note = path.join(branch, 'note.txt');
  const rootBashrc = path.join(home, 'root-bashrc');
  let app;
  try {
    await Promise.all([first, next, branch, shell].map(directory => fs.mkdir(directory, { recursive: true })));
    await fs.writeFile(note, 'original');
    await fs.writeFile(rootBashrc, '');
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'), YHWH_NODE: process.execPath,
      YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: rootBashrc, YHWH_TAB_ANCHOR: '',
      yhwh_autosave: 'false', yhwh_terminal: 'false' };
    for (const name of ['ELECTRON_RUN_AS_NODE', 'BINNAMON_SESSION', 'QDE_MINIMAL', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'YHWH_USER_PREFIX']) delete env[name];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', start], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.active());
    const run = command => page.evaluate(command => window.YHWH.run(command), command);
    const history = page.getByRole('group', { name: 'Workspace history' });
    const undo = history.getByRole('button', { name: 'Undo workspace change' });
    const redo = history.getByRole('button', { name: 'Redo workspace change' });
    await undo.waitFor();
    assert.equal(await undo.isDisabled(), true);
    assert.equal(await redo.isDisabled(), true);
    assert.equal(await page.locator('#files .navigation-buttons [data-command="files-back"], #files .navigation-buttons [data-command="forward"]').count(), 0);

    const goto = directory => page.evaluate(directory => window.YHWH.navigate(directory, window.YHWH.active()), directory);
    const current = () => page.evaluate(() => window.YHWH.active().id);
    const at = (id, cwd) => page.waitForFunction(({ id, cwd }) => {
      const active = window.YHWH.active();
      return active.id === id && active.cwd === cwd;
    }, { id, cwd });
    const focusFiles = async () => {
      await run('focus-files');
      await page.waitForFunction(() => document.activeElement.id === 'file-list');
    };
    const terminalRun = source => page.evaluate(source => window.yhwh.call('terminal:run', window.YHWH.active().id, source), source);
    const shellCwd = async (id, directory, marker) => {
      await terminalRun(`printf '\\n${marker}:%s\\n' "$PWD"`);
      await page.waitForFunction(({ id, text }) => {
        const buffer = window.YHWH.tabs.find(tab => tab.id === id)?.terminal?.buffer.active;
        return buffer && Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index)?.translateToString(true)).includes(text);
      }, { id, text: `${marker}:${directory}` });
    };

    const firstTab = await current();
    await at(firstTab, start);
    await goto(first);
    await at(firstTab, first);
    await page.evaluate(second => window.YHWH.newTab(second), second);
    const secondTab = await current();
    assert.notEqual(firstTab, secondTab);
    await at(secondTab, second);
    await goto(next);
    await at(secondTab, next);
    await focusFiles();
    await page.keyboard.press('Control+z');
    await at(secondTab, second);
    await page.keyboard.press('Control+z');
    await at(firstTab, start);
    assert.equal(await undo.isDisabled(), true);
    await redo.click();
    await at(firstTab, first);
    await page.keyboard.press('Control+y');
    await at(secondTab, next);
    assert.equal(await redo.isDisabled(), true);

    await undo.click();
    await at(secondTab, second);
    await goto(second);
    assert.equal(await redo.isEnabled(), true);
    await assert.rejects(goto(path.join(second, 'missing')), /ENOENT/);
    await at(secondTab, second);
    assert.equal(await redo.isEnabled(), true);
    await redo.click();
    await at(secondTab, next);
    await undo.click();
    await at(secondTab, second);
    await goto(branch);
    assert.equal(await redo.isDisabled(), true);

    await page.evaluate(note => window.YHWH.openFile(note, window.YHWH.active(), { edit: true, keepDirectory: true }), note);
    const editor = page.locator('#documents .document-content:visible .cm-content');
    await editor.waitFor();
    await editor.press('Control+End');
    await page.keyboard.insertText(' edited');
    const editorContents = expected => page.waitForFunction(expected => window.YHWH.getEditor().state.doc.toString() === expected, expected);
    await editorContents('original edited');
    await editor.press('Control+z');
    await editorContents('original');
    await at(secondTab, branch);
    assert.equal(await redo.isDisabled(), true);
    await editor.press('Control+Shift+z');
    await editorContents('original edited');
    await editor.press('Control+z');
    await editorContents('original');
    assert.equal(await fs.readFile(note, 'utf8'), 'original');

    await shellCwd(secondTab, branch, 'BRANCH');
    await terminalRun(`cd -- ${quote(shell)}`);
    await at(secondTab, shell);
    await run('focus-terminal');
    await page.waitForFunction(() => document.activeElement.matches('#terminals textarea'));
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+y');
    await shellCwd(secondTab, shell, 'NATIVE');
    await at(secondTab, shell);
    await undo.click();
    await at(secondTab, branch);
    await shellCwd(secondTab, branch, 'UNDONE');
    await redo.click();
    await at(secondTab, shell);
    await shellCwd(secondTab, shell, 'REDONE');
    assert.equal(await fs.readFile(note, 'utf8'), 'original');
    console.log(`✓ ${interfaceName}: workspace history across tabs, editor and terminal shortcuts, and shell cwd`);

    const changeDirectory = page.getByRole('group', { name: 'Change directory' });
    const back = changeDirectory.getByRole('button', { name: 'Back', exact: true });
    const forward = changeDirectory.getByRole('button', { name: 'Forward', exact: true });
    const newTab = directory => page.evaluate(directory => window.YHWH.newTab(directory).then(tab => tab.id), directory);
    const selectTab = id => page.locator(`#tabs [data-tab-id="${id}"]`).click();
    const directoryTab = await newTab(start);
    await focusFiles();
    await at(directoryTab, start);
    assert.equal(await back.isDisabled(), true);
    assert.equal(await forward.isDisabled(), true);

    const visits = [start, first, ...Array.from({ length: 34 }, (_, index) => index % 2 === 0 ? second : next)];
    for (const directory of visits.slice(1)) await goto(directory);
    assert.equal(await forward.isDisabled(), true);
    for (const directory of visits.slice(0, -1).reverse()) {
      await back.click();
      await at(directoryTab, directory);
    }
    assert.equal(await back.isDisabled(), true);
    for (const directory of visits.slice(1)) {
      await forward.click();
      await at(directoryTab, directory);
    }
    assert.equal(await forward.isDisabled(), true);

    await back.click();
    await at(directoryTab, second);
    await goto(second);
    await assert.rejects(goto(path.join(second, 'missing')), /ENOENT/);
    await at(directoryTab, second);
    assert.equal(await forward.isEnabled(), true);

    const freshTab = await newTab(start);
    await focusFiles();
    assert.equal(await back.isDisabled(), true);
    assert.equal(await forward.isDisabled(), true);
    await goto(first);
    await back.click();
    await at(freshTab, start);
    const files = page.getByRole('listbox', { name: 'Directory contents' });
    await files.getByText('first', { exact: true }).click();
    await page.keyboard.press('F2');
    const renameFolder = page.getByRole('textbox', { name: 'Rename folder', exact: true });
    await renameFolder.fill('renamed-first');
    await renameFolder.press('Enter');
    await files.getByText('renamed-first', { exact: true }).waitFor();
    await forward.click();
    await at(freshTab, path.join(start, 'renamed-first'));
    assert.equal(await forward.isDisabled(), true);

    await selectTab(directoryTab);
    await at(directoryTab, second);
    assert.equal(await forward.isEnabled(), true);
    await terminalRun(`cd -- ${quote(branch)}`);
    await at(directoryTab, branch);
    assert.equal(await forward.isDisabled(), true);
    await back.click();
    await at(directoryTab, second);
    await shellCwd(directoryTab, second, 'DIRECTORY_BACK');
    await forward.click();
    await at(directoryTab, branch);
    await shellCwd(directoryTab, branch, 'DIRECTORY_FORWARD');

    const removed = path.join(home, 'removed');
    const replaced = path.join(home, 'replaced');
    await Promise.all([fs.mkdir(removed), fs.mkdir(replaced)]);
    await goto(removed);
    await goto(replaced);
    await goto(next);
    await Promise.all([fs.rmdir(removed), fs.rmdir(replaced).then(() => fs.writeFile(replaced, 'A file now'))]);
    await back.click();
    await at(directoryTab, branch);
    await forward.click();
    await at(directoryTab, next);
    assert.equal(await forward.isDisabled(), true);
    console.log(`✓ ${interfaceName}: per-tab directory history, branching, renamed and removed folders, and shell cwd`);

    const shortcutTab = await newTab(start);
    await focusFiles();
    await files.getByText('renamed-first', { exact: true }).click();
    await page.keyboard.press('Alt+ArrowDown');
    await at(shortcutTab, path.join(start, 'renamed-first'));
    await page.keyboard.press('Alt+Home');
    await at(shortcutTab, home);
    await page.keyboard.press('Backspace');
    await at(shortcutTab, path.join(start, 'renamed-first'));
    await page.keyboard.press('Alt+ArrowLeft');
    await at(shortcutTab, start);
    await page.keyboard.press('Alt+ArrowRight');
    await at(shortcutTab, path.join(start, 'renamed-first'));
    await page.keyboard.press('Alt+ArrowUp');
    await at(shortcutTab, start);
    await page.keyboard.press('Control+l');
    const location = page.getByRole('textbox', { name: 'Current directory' });
    await location.fill(next + 'x');
    await location.press('Backspace');
    assert.equal(await location.inputValue(), next);
    await location.press('Enter');
    await at(shortcutTab, next);
    console.log(`✓ ${interfaceName}: Files keyboard navigation and editable location`);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  for (const interfaceName of ['default', 'three']) await verify(interfaceName);
})().catch(error => { console.error(error); process.exitCode = 1; });
