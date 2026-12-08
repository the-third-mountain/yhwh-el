const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { executable } = require('../../lib/executable.cjs');
const workspaceScreen = require('../app/workspace-screen.cjs');

test('a workspace terminal streams at the requested size and can be cancelled', {
  skip: !['linux', 'darwin'].includes(process.platform), timeout: 15000,
}, async t => {
  const cwd = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'yhwh-workspace-screen-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const host = fork(path.join(__dirname, '../../tools/default/terminal-host.cjs'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const stopped = once(host, 'exit');
  t.after(async () => {
    if (host.connected) host.disconnect();
    await stopped;
  });
  assert.equal(workspaceScreen.available(host), true);
  assert.throws(() => workspaceScreen.dimensions(host, 'sl | cat', { cols: 42, rows: 12 }), /accepts sl/);
  const screen = workspaceScreen.dimensions(host, ' sl -a ', { cols: 42, rows: 12 });
  const options = { file: 'sh', cwd, env: { WORKSPACE_FIXTURE: 'exported' }, screen };
  const controller = new AbortController();
  let output = '';
  const record = (stream, data) => { assert.equal(stream, 'stdout'); output += data; };
  const result = await workspaceScreen.run(host, {
    ...options, args: ['-c', 'stty size && printf "%s\n%s\n" "$PWD" "$WORKSPACE_FIXTURE"; exit 7'],
  }, controller.signal, record);
  assert.deepEqual(result, { code: 7 });
  assert.equal(output.replaceAll('\r', ''), `12 42\n${cwd}\nexported\n`);

  const job = new AbortController();
  let processId;
  const cancelled = await workspaceScreen.run(host, {
    ...options, args: ['-c', 'printf "%s\n" "$$"; exec sleep 30'],
  }, job.signal, (_stream, data) => {
    processId = Number(data.trim());
    job.abort();
  });
  assert.deepEqual(cancelled, { cancelled: true });
  assert.ok(Number.isInteger(processId) && processId > 1);
  const exited = () => {
    try { process.kill(processId, 0); return false; }
    catch (error) { if (error.code === 'ESRCH') return true; throw error; }
  };
  for (let i = 0; i < 50 && !exited(); i++) await delay(20);
  assert.ok(exited(), 'the cancelled process has exited');

  const train = await executable('sl').catch(() => null);
  await t.test('the system sl emits changing terminal frames and exits on its own', { skip: !train }, async () => {
    output = '';
    let cursorChunks = 0;
    const result = await workspaceScreen.run(host, {
      ...options, file: train, args: [], screen: { rows: 20, cols: 48 },
    }, controller.signal, (stream, data) => {
      record(stream, data);
      if (data.includes('\x1b[')) cursorChunks++;
    });
    // Some sl distributions use status 1 for the original mistyped command.
    assert.ok([0, 1].includes(result.code));
    assert.ok(cursorChunks > 1, 'cursor updates streamed before exit');
    assert.match(output, /\x1b\[\?1049h/);
    assert.match(output, /\x1b\[\?1049l/);
  });
});
