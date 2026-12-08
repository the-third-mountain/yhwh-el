const { createConnection } = require('node:net');

const socket = createConnection(process.argv[2]);
let answered = false;
socket.on('data', data => { answered = true; process.stdout.write(data); });
socket.once('end', () => { if (!answered) process.exitCode = 1; });
socket.once('error', () => { process.exitCode = 1; });
