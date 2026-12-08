const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:net');
const { spawnSync } = require('node:child_process');
const { quote } = require('../../lib/shell.cjs');

const supportedShell = name => /^(?:bash|zsh|fish|sh|dash|ash|ksh)$/.test(name);
const unavailable = message => ({ state: 'unavailable', message });
let systemSudo;

function trustedSudo() {
  if (systemSudo !== undefined) return systemSudo;
  systemSudo = null;
  if (!['linux', 'darwin'].includes(process.platform) || !process.geteuid?.()) return systemSudo;
  const candidates = process.platform === 'linux' ? ['/run/wrappers/bin/sudo', '/usr/bin/sudo', '/bin/sudo'] : ['/usr/bin/sudo'];
  for (const filename of candidates) {
    try {
      const file = fs.statSync(filename);
      // Exclude PATH, user binaries and packages without system privilege.
      if (!file.isFile() || file.uid !== 0 || (file.mode & 0o4022) !== 0o4000) continue;
      fs.accessSync(filename, fs.constants.X_OK);
      const release = spawnSync(filename, ['-V'], { encoding: 'utf8', timeout: 1500, maxBuffer: 64 * 1024 });
      const version = /^Sudo version (\d+)\.(\d+)\.(\d+)/m.exec(release.stdout || '');
      const [major, minor, patch] = (version || []).slice(1).map(Number);
      systemSudo = { filename, noUpdate: major > 1 || (major === 1 && (minor > 9 || (minor === 9 && patch >= 12))) };
      break;
    } catch {}
  }
  return systemSudo;
}

function foregroundShell(pid) {
  // OSC prompt markers can also be written by commands running in the tty.
  // Verify that the kernel has returned control of input to the shell.
  if (process.platform === 'linux') {
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');
      return Number(fields[2]) > 0 && Number(fields[4]) !== 0 && fields[2] === fields[5];
    } catch { return false; }
  }
  if (process.platform === 'darwin') {
    const result = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'pgid=', '-o', 'tpgid='], { encoding: 'utf8', timeout: 300 });
    const [group, foreground] = (result.stdout || '').trim().split(/\s+/);
    return result.status === 0 && Number(group) > 0 && group === foreground;
  }
  return false;
}

function createExodusTerminal({ sudo, write, interrupt, ready, flush, notify, shellQuote = quote }) {
  let value = { state: 'idle' }, job, revokeRequested = false, mayHaveTicket = false, closeTimer, closing;
  function report(state, message) {
    value = message ? { state, message } : { state };
    notify(value);
    return value;
  }
  function cleanup() {
    job?.passwordSocket?.destroy();
    job?.askpassServer?.close();
    if (job?.directory) fs.rmSync(job.directory, { recursive: true, force: true });
    job = null;
  }
  function completeClose() {
    if (!closing) return;
    clearTimeout(closeTimer);
    const close = closing; closing = null; close();
  }
  function prompt() {
    if (!job?.started || !ready()) return;
    const { action, receipt, resolve } = job;
    let success = false;
    try { success = fs.readFileSync(receipt, 'utf8') === '0'; }
    catch {}
    cleanup();
    if (action === 'revoke') {
      mayHaveTicket = !success;
      revokeRequested = false;
      if (!success) report('idle', 'sudo did not confirm invalidation in this terminal.');
      completeClose();
    } else if (!revokeRequested) {
      if (action === 'status' && !success) report('idle', 'The terminal’s sudo authorization expired.');
      else if (success) report('ready', sudo.noUpdate ? undefined : 'Last sudo validation succeeded in this terminal. sudo will check it again when used.');
      else report('denied', 'sudo authentication did not complete.');
    }
    resolve?.(value);
  }
  function dispatch() {
    if (!ready() || (!job && !revokeRequested)) return false;
    if (job?.receipt) return true;
    if (!job && revokeRequested) {
      revokeRequested = false;
      job = { action: 'revoke' };
    }
    const current = job, { action } = current;
    const flags = action === 'status' ? '-N -n -v >/dev/null 2>&1' : '-k >/dev/null 2>&1';
    function failed() {
      if (job !== current) return;
      cleanup();
      const result = report('unavailable', 'Unable to start sudo in this terminal.');
      current.resolve?.(result);
      completeClose();
    }
    function start(command) {
      if (job !== current) return;
      if (!ready()) { failed(); return; }
      current.started = true;
      if (action === 'authenticate') mayHaveTicket = true;
      write(command);
    }
    try {
      current.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yhwh-exodus-'));
      current.receipt = path.join(current.directory, 'status');
      fs.closeSync(fs.openSync(current.receipt, 'wx', 0o600));
      const receipt = shellQuote(current.receipt);
      const outcome = `&& printf 0 > ${receipt} || printf 1 > ${receipt}`;
      const command = shellQuote(sudo.filename);
      if (action !== 'authenticate') start(`${command} ${flags} ${outcome}`);
      else {
        const helper = path.join(current.directory, 'askpass');
        const socketPath = path.join(current.directory, 'socket');
        const script = path.join(__dirname, 'exodus-askpass.cjs');
        fs.writeFileSync(helper, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(script)} ${quote(socketPath)}\n`, { mode: 0o700 });
        const server = current.askpassServer = createServer(socket => {
          if (job !== current || !current.started || current.passwordSocket || revokeRequested) { socket.destroy(); return; }
          current.passwordSocket = socket;
          socket.on('error', () => socket.destroy());
          socket.on('close', () => { if (current.passwordSocket === socket) current.passwordSocket = null; });
          report('password');
        });
        server.on('error', failed);
        server.listen(socketPath, () => {
          try { start(`SUDO_ASKPASS=${shellQuote(helper)} ${command} -A -v ${outcome}`); }
          catch { failed(); }
        });
      }
    } catch { failed(); }
    return true;
  }
  function revoke() {
    report('idle');
    if (job && !job.started) {
      job.resolve?.(value);
      cleanup();
    }
    if (mayHaveTicket && job?.action !== 'revoke') revokeRequested = true;
    if (job?.action === 'authenticate') {
      job.passwordSocket?.destroy();
      interrupt();
    }
    flush();
    return value;
  }
  function request(action, password) {
    if (closing) return unavailable('This terminal is closing.');
    if (action === 'revoke') return revoke();
    if (action === 'password') {
      if (typeof password !== 'string' || Buffer.byteLength(password) > 4096 || /[\0\r\n]/.test(password)) {
        throw new Error('Enter a single line password.');
      }
      const socket = job?.passwordSocket;
      if (!socket || socket.destroyed || value.state !== 'password') return value;
      job.passwordSocket = null;
      socket.end(password + '\n');
      return report('pending');
    }
    if (action === 'authenticate') {
      if (!job && !revokeRequested) {
        job = { action };
        report('pending');
        flush();
      }
      return value;
    }
    if (action !== 'status') throw new Error('Unknown Exodus operation.');
    if (value.state !== 'ready' || !sudo.noUpdate) return value;
    if (job?.action === 'status') return job.result;
    if (!ready()) return unavailable('Wait for the terminal prompt to check its sudo authorization.');
    const { promise, resolve } = Promise.withResolvers();
    job = { action, resolve, result: promise };
    flush();
    return promise;
  }
  function close(terminate) {
    if (closing) return;
    if (!mayHaveTicket) { terminate(); return; }
    closing = terminate;
    closeTimer = setTimeout(completeClose, 1000);
    if (!ready() && job?.action !== 'authenticate' && job?.action !== 'revoke') interrupt();
    revoke();
  }
  function dispose() {
    clearTimeout(closeTimer);
    job?.resolve?.(unavailable('The terminal closed.'));
    cleanup();
  }
  return { request, dispatch, prompt, close, dispose,
    hidesOutput: () => Boolean(job?.started), ownsInput: () => job?.action === 'authenticate' };
}

module.exports = { trustedSudo, supportedShell, foregroundShell, unavailable, createExodusTerminal };
