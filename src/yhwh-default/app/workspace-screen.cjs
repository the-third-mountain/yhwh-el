const { randomUUID } = require('node:crypto');

const screenCommand = /^sl(?:[ \t]+-[A-Za-z]+)*$/;
const screenPlatforms = new Set(['linux', 'darwin']);
const outputLimit = 1024 * 1024;

function available(host) {
  return screenPlatforms.has(process.platform) && host?.connected === true;
}

function dimensions(host, source, screen) {
  if (!available(host)) throw new Error('Workspace terminal screens require a desktop terminal host.');
  if (!screenCommand.test(source.trim())) throw new Error('The workspace terminal screen accepts sl with optional flags.');
  const { cols, rows } = screen ?? {};
  if (!Number.isInteger(cols) || !Number.isInteger(rows)) throw new Error('Choose whole terminal columns and rows.');
  return { cols: Math.max(2, Math.min(500, cols)), rows: Math.max(2, Math.min(200, rows)) };
}

function run(host, options, signal, onData) {
  if (signal.aborted) return Promise.resolve({ cancelled: true });
  if (!available(host)) return Promise.reject(new Error('The desktop terminal host is unavailable.'));
  const { file, args, cwd, env, screen } = options;
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    let bytes = 0, finished = false;
    function finish(error, result) {
      if (finished) return;
      finished = true;
      host.off('message', receive);
      host.off('disconnect', disconnected);
      signal.removeEventListener('abort', cancel);
      if (error) reject(error);
      else resolve(result);
    }
    function stop() {
      if (host.connected) host.send({ type: 'close', id }, () => {});
    }
    function cancel() {
      stop();
      finish(null, { cancelled: true });
    }
    function disconnected() { finish(new Error('The desktop terminal host stopped.')); }
    function receive(message) {
      if (message.id !== id || message.workspaceScreen !== true) return;
      if (message.type === 'data') {
        bytes += Buffer.byteLength(message.data);
        if (bytes > outputLimit) {
          stop();
          finish(new Error('Command output exceeds 1 MiB.'));
        } else onData('stdout', message.data);
      }
      if (message.type === 'exit') finish(null, { code: message.code });
      if (message.type === 'error') finish(new Error(message.message));
    }
    host.on('message', receive);
    host.once('disconnect', disconnected);
    signal.addEventListener('abort', cancel, { once: true });
    host.send({ type: 'start', id, cwd, env, program: { file, args, workspaceScreen: screen } }, error => {
      if (error) finish(error);
    });
  });
}

module.exports = { available, dimensions, run };
