const net = require('node:net');
const { spawn } = require('node:child_process');

const port = Number(process.env.PORT || 4000);
const host = '127.0.0.1';

function startBackend() {
  const child = spawn('npm', ['run', 'start:dev', '--workspace=@nirvagam/backend'], {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: process.env,
  });

  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 1);
  });
}

const probe = net.createConnection({ host, port });
probe.setTimeout(750);
probe.once('connect', () => {
  probe.destroy();
  console.log(`[backend] Reusing the existing backend on port ${port}.`);
  process.exit(0);
});
probe.once('timeout', () => {
  probe.destroy();
  startBackend();
});
probe.once('error', () => {
  probe.destroy();
  startBackend();
});
