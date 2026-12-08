#!/usr/bin/env node
require('./default/cli.cjs').main(process.argv.slice(2)).catch(error => {
  console.error('yhwh-el: ' + error.message);
  process.exitCode = 1;
});
