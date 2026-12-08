const os = require('node:os');
const path = require('node:path');
const paths = require('./paths.cjs');
const { quote } = require('./shell.cjs');
const { changeShellFile } = require('./shell-file.cjs');
const { userRc, userRcTarget, readUserRc, ensureUserRc, changeUserRc } = require('./user-rc.cjs');

const begin = '# >>> YHWH shell setup >>>';
const end = '# <<< YHWH shell setup <<<';

const setupTag = ' # yhwh-shell-setup';

function shellSetup(prefix, env) {
  const bin = path.join(prefix, 'bin');
  const launcher = env.YHWH_LAUNCHER_DIR || path.join(paths.root, 'bin');
  if ([bin, launcher].some(directory => !path.isAbsolute(directory) || /[:\r\n]/.test(directory))) {
    throw new Error('Choose an absolute shell prefix and launcher directory without colons or newlines.');
  }
  const bashCompletion = quote(path.join(paths.root, 'lib/bash/completions/yhwh.bash'));
  const zshCompletion = quote(path.join(paths.root, 'lib/zsh/completions/yhwh.zsh'));
  return [begin,
    'export PREFIX="${PREFIX:-$HOME/.global}"',
    `if [ -z "\${YHWH_USER_PREFIX-}" ]; then export YHWH_USER_PREFIX=${quote(prefix)}; fi`,
    '__yhwh_shell_path() (',
    '  next=$1',
    '  if [ "$1" != "$2" ]; then next="$next:$2"; fi',
    '  if [ "$3" != "$1" ] && [ "$3" != "$2" ]; then next="$next:$3"; fi',
    '  if [ "${PATH+x}" = x ]; then',
    '    remaining=$PATH',
    '    while :; do',
    '      entry=${remaining%%:*}',
    '      if [ "$entry" != "$1" ] && [ "$entry" != "$2" ] && [ "$entry" != "$3" ]; then next="$next:$entry"; fi',
    '      case $remaining in *:*) remaining=${remaining#*:} ;; *) break ;; esac',
    '    done',
    '  fi',
    '  printf "%s." "$next"',
    ')',
    `__yhwh_path=$(__yhwh_shell_path ${quote(launcher)} "$YHWH_USER_PREFIX/bin" "$PREFIX/bin")`,
    'export PATH="${__yhwh_path%.}"',
    'unset __yhwh_path',
    'unset -f __yhwh_shell_path',
    'case ":${MANPATH-}:" in *":$PREFIX/usr/share/man:"*) ;; *) export MANPATH="$PREFIX/usr/share/man:${MANPATH-}" ;; esac',
    'case ":${LD_LIBRARY_PATH-}:" in *":$PREFIX/lib:"*) ;; *) export LD_LIBRARY_PATH="$PREFIX/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" ;; esac',
    'if ! command -v getat >/dev/null 2>&1; then getat() { command yhwh get at "$@"; }; fi',
    'if ! command -v setat >/dev/null 2>&1; then setat() { command yhwh set at "$@"; }; fi',
    `if [ -n "\${BASH_VERSION-}" ] && command -v complete >/dev/null 2>&1 && [ -r ${bashCompletion} ]; then . ${bashCompletion}; fi`,
    `if [ -n "\${ZSH_VERSION-}" ] && [ -r ${zshCompletion} ]; then`,
    '  if ! command -v compdef >/dev/null 2>&1 && [[ -o interactive ]]; then autoload -Uz compinit && compinit; fi',
    `  if command -v compdef >/dev/null 2>&1; then . ${zshCompletion}; fi`,
    'fi', '__yhwh_home_rc_loaded=1', end, ''].join('\n');
}

async function installUserRc({ home = os.homedir(), prefix, env = process.env }) {
  const setup = path.join(path.dirname(userRcTarget(home)), 'yhwh-shell');
  const managed = shellSetup(prefix, env);
  await ensureUserRc(home);
  await changeShellFile(setup, source => {
    if (source && (!source.startsWith(begin + '\n') || !source.trimEnd().endsWith('\n' + end))) {
      throw new Error(`${setup} is not a managed YHWH shell setup file.`);
    }
    return managed;
  }, { initial: () => '', createParent: true });
  return changeUserRc(source => {
    const newline = source.includes('\r\n') ? '\r\n' : '\n';
    const lines = source.split(/\r?\n/).filter(line => !line.endsWith(setupTag));
    if (lines.at(-1) === '') lines.pop();
    const literal = quote(setup);
    return [...lines, `[ ! -r ${literal} ] || . ${literal}${setupTag}`, ''].join(newline);
  }, home);
}

async function userRcStatus(home = os.homedir()) {
  const source = await readUserRc(home);
  return { filename: userRc(home), exists: source !== null,
    installed: Boolean(source?.split(/\r?\n/).some(line => line.endsWith(setupTag))) };
}

module.exports = { installUserRc, userRcStatus };
