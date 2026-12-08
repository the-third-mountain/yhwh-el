const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { spawn } = require('node-pty');
const { createExodusTerminal, foregroundShell } = require('../app/exodus-sudo.cjs');
const { quote } = require('../../lib/shell.cjs');

test('the existing tty validates and revokes a sudo ticket using a private password prompt', {
  skip: !['linux', 'darwin'].includes(process.platform),
  timeout: 12000,
}, async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-sudo-fixture-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'sudo');
  await fs.writeFile(filename, [
    '#!/bin/sh',
    'test -t 0 || exit 3',
    'printf "%s:%s\n" "$(tty)" "$*" >> "$SUDO_FIXTURE/calls"',
    'case "$*" in',
    '  "-A -v")',
    '    if test -e "$SUDO_FIXTURE/denied"; then exit 1; fi',
    '    if test -e "$SUDO_FIXTURE/wait"; then sleep 30; fi',
    '    answer=$("$SUDO_ASKPASS") || exit 1',
    '    if [ "$answer" != "fixture password" ]; then answer=$("$SUDO_ASKPASS") || exit 1; fi',
    '    [ "$answer" = "fixture password" ] || exit 1',
    '    touch "$SUDO_FIXTURE/ticket" ;;',
    '  "-N -n -v") test -e "$SUDO_FIXTURE/ticket" ;;',
    '  "-k") rm -f "$SUDO_FIXTURE/ticket" ;;',
    '  *) exit 2 ;;',
    'esac',
    '',
  ].join('\n'), { mode: 0o700 });
  const shell = spawn('bash', ['--noprofile', '--norc', '-i'], {
    cwd: directory, env: { ...process.env, SUDO_FIXTURE: directory, PS1: 'yhwh-test-prompt> ', PROMPT_COMMAND: '' },
    cols: 120, rows: 24,
  });
  let ready = false, tail = '', display = '', terminated = false;
  const states = [], commands = [];
  const controller = createExodusTerminal({
    sudo: { filename, noUpdate: true },
    ready: () => ready && foregroundShell(shell.pid),
    flush() { if (ready) controller.dispatch(); },
    write(command) {
      commands.push(command);
      ready = false;
      shell.write(`\x15 ${command}\r`);
    },
    interrupt: () => shell.write('\x03'),
    notify: value => states.push(value.state),
  });
  shell.onData(data => {
    if (!controller.hidesOutput()) display += data;
    tail = (tail + data).slice(-4096);
    if (!tail.includes('yhwh-test-prompt> ')) return;
    tail = '';
    ready = true;
    controller.prompt();
    controller.dispatch();
  });
  const finished = new Promise(resolve => shell.onExit(resolve));
  t.after(async () => {
    controller.dispose();
    if (!terminated) shell.kill();
    await finished;
  });
  async function until(check) {
    for (let i = 0; i < 100 && !await check(); i++) await delay(20);
    assert.ok(await check(), `Timed out; received ${states.join(', ')}`);
  }
  await until(() => ready);
  const ticket = path.join(directory, 'ticket');
  const denied = path.join(directory, 'denied');
  const active = () => fs.access(ticket).then(() => true, () => false);
  assert.deepEqual(controller.request('status'), { state: 'idle' });
  await fs.writeFile(denied, '');
  const spoof = path.join(directory, 'spoof-prompt');
  await fs.writeFile(spoof, '#!/bin/sh\nprintf "yhwh-test-prompt> "\nsleep 0.5\n', { mode: 0o700 });
  ready = false;
  shell.write(`${quote(spoof)}\r`);
  await until(() => ready && !foregroundShell(shell.pid));
  assert.deepEqual(controller.request('authenticate'), { state: 'pending' });
  assert.equal(commands.length, 0, 'a foreground command cannot grant itself prompt status');
  await until(() => ready && states.at(-1) === 'denied');
  assert.equal(await active(), false);
  await fs.unlink(denied);
  controller.request('authenticate');
  await until(() => states.at(-1) === 'password');
  assert.equal(controller.ownsInput(), true);
  assert.throws(() => controller.request('password', 'line one\nline two'), /single line/);
  assert.deepEqual(controller.request('password', 'wrong password'), { state: 'pending' });
  await until(() => states.at(-1) === 'password');
  controller.request('password', 'fixture password');
  await until(() => ready && states.at(-1) === 'ready');
  assert.equal(controller.ownsInput(), false);
  assert.equal(await active(), true);
  assert.deepEqual(await controller.request('status'), { state: 'ready' });
  await fs.unlink(ticket);
  assert.equal((await controller.request('status')).state, 'idle');
  controller.request('authenticate');
  await until(() => states.at(-1) === 'password');
  controller.request('password', 'fixture password');
  await until(() => ready && states.at(-1) === 'ready');
  assert.equal(controller.request('revoke').state, 'idle');
  await until(async () => ready && !await active());
  const waiting = path.join(directory, 'wait');
  const callsFile = path.join(directory, 'calls');
  const calls = async () => (await fs.readFile(callsFile, 'utf8')).trim().split('\n');
  await fs.writeFile(waiting, '');
  controller.request('authenticate');
  await until(async () => (await calls()).length === 7);
  assert.equal(controller.request('revoke').state, 'idle');
  await until(async () => ready && (await calls()).length === 8);
  assert.equal(await active(), false);
  await fs.unlink(waiting);
  controller.request('authenticate');
  await until(() => states.at(-1) === 'password');
  controller.request('password', 'fixture password');
  await until(() => ready && states.at(-1) === 'ready');
  controller.close(() => { terminated = true; shell.kill(); });
  await finished;
  assert.equal(await active(), false);
  for (const line of commands) assert.doesNotMatch(line, /-S\b|fixture password|wrong password/i);
  assert.doesNotMatch(display, /SUDO_ASKPASS|yhwh-exodus-|fixture password|wrong password/i);
  const invocations = await calls();
  assert.ok(invocations[0].startsWith('/dev/'));
  assert.equal(new Set(invocations.map(call => call.split(':')[0])).size, 1);
  assert.deepEqual(invocations.map(call => call.split(':')[1]), ['-A -v', '-A -v', '-N -n -v', '-N -n -v', '-A -v', '-k', '-A -v', '-k', '-A -v', '-k']);
});
