import { execFile, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electron = require('electron');
const args = process.argv.slice(2);

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], () => {});
  } else {
    try {
      process.kill(pid);
    } catch {
      // The process may have exited already.
    }
  }
}

function run(extra, watchFailure) {
  return new Promise((resolve) => {
    const child = spawn(electron, ['.', ...extra, ...args], {
      stdio: ['ignore', 'inherit', 'pipe'],
    });
    let stderr = '';
    let settled = false;
    let retryTimer;

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(retryTimer);
      resolve({ code, stderr });
    };

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      process.stderr.write(chunk);
      if (watchFailure && !retryTimer && /RENDERER_GONE|Sandboxed processes cannot read|AppContainer/i.test(stderr)) {
        retryTimer = setTimeout(() => {
          killTree(child.pid);
          finish(3);
        }, 1200);
      }
    });

    child.on('close', (code) => finish(code ?? 0));
  });
}

const alreadyUnsafe = args.includes('--no-sandbox');
const first = await run([], true);

if (!alreadyUnsafe && first.code !== 0 && /RENDERER_GONE|Sandboxed processes cannot read|AppContainer/i.test(first.stderr)) {
  console.warn('\n[vesper] The Chromium sandbox failed in this folder.');
  console.warn('[vesper] Retrying without it. A normal install folder does not need this.\n');
  const second = await run(['--no-sandbox'], false);
  process.exit(second.code);
}

process.exit(first.code);
