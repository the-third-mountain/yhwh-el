#!/usr/bin/env node
const [action, ...args] = process.argv.slice(2);
const command = action === 'desktop-keys' ? listDesktopKeys(args)
  : require('../lib/cli.cjs').main();
command.then(code => { process.exitCode = code || 0; }).catch(error => {
  console.error('yhwh: ' + error.message);
  process.exitCode = 1;
});

async function listDesktopKeys(args) {
  const usage = 'Usage: yhwh-el --workspace-cli desktop-keys [DIRECTORY]';
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) { console.log(usage); return; }
  if (args.length > 1 || args[0]?.startsWith('-')) throw new Error(usage);
  const { desktopKeys } = require('../lib/desktop-keys.cjs');
  const { resolveConfig } = require('../yhwh-default/app/config.cjs');
  const keys = require('../lib/keys.cjs');
  const config = await resolveConfig(args[0] || process.cwd(), { globalOnly: args.length === 0 });
  config.keys = await keys.load(config);
  console.log(JSON.stringify(desktopKeys(config)));
}
