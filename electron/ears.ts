import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

type Answer = { text?: string; error?: string };
type Pending = { resolve: (answer: Answer) => void; timer: NodeJS.Timeout };

const READY_TIMEOUT_MS = 180_000; // the first start loads the Whisper model
const LISTEN_TIMEOUT_MS = 60_000; // up to 20 s of speech, plus transcription

let service: ChildProcessWithoutNullStreams | null = null;
let ready: Promise<void> | null = null;
let resolveReady: (() => void) | null = null;
let rejectReady: ((error: Error) => void) | null = null;
let isReady = false;
let reserved = false;
let pending: Pending | null = null;
let buffer = '';

/**
 * Her ears: the local Whisper model, in the project's Python environment.
 * One long-running helper, so the model loads only once.
 */
export async function listenForSpeech(root: string): Promise<Answer> {
  if (reserved) return { error: 'I am still listening.' };
  reserved = true;

  try {
    await ensureService(root);
  } catch (error) {
    reserved = false;
    return { error: error instanceof Error ? error.message : String(error) };
  }
  if (!service) {
    reserved = false;
    return { error: 'Her ears are not running.' };
  }

  return new Promise<Answer>((resolve) => {
    const done = (answer: Answer): void => {
      reserved = false;
      resolve(answer);
    };
    const timer = setTimeout(() => {
      pending = null;
      done({ error: 'Listening took too long. Try again.' });
    }, LISTEN_TIMEOUT_MS);
    pending = { resolve: done, timer };
    service?.stdin.write('listen\n');
  });
}

export function disposeEars(): void {
  const child = service;
  service = null;
  ready = null;
  isReady = false;
  resolveReady = rejectReady = null;
  buffer = '';
  if (pending) {
    clearTimeout(pending.timer);
    pending.resolve({ error: 'Her ears stopped.' });
    pending = null;
  }
  if (!child) return;
  try {
    child.stdin.write('quit\n');
  } catch {
    // The helper may have exited already.
  }
  setTimeout(() => {
    try {
      child.kill();
    } catch {
      // Nothing left to stop.
    }
  }, 1500);
}

function ensureService(root: string): Promise<void> {
  if (service && ready) return ready;

  const child = spawn(pythonPath(root), ['-u', '-m', 'vesper.listen_service'], {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
  });
  service = child;
  buffer = '';
  isReady = false;

  ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      failService(new Error('Her ears took too long to start.'));
    }, READY_TIMEOUT_MS);
    resolveReady = () => {
      clearTimeout(timer);
      resolve();
    };
    rejectReady = (error) => {
      clearTimeout(timer);
      reject(error);
    };
  });

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    let at = buffer.indexOf('\n');
    while (at >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (line) onLine(line);
      at = buffer.indexOf('\n');
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    const text = chunk.trim();
    if (text) console.log(`[ears] ${text}`);
  });

  child.on('error', (error) => {
    if (service === child) failService(new Error(`Her ears could not start: ${error.message}`));
  });
  child.on('exit', (code) => {
    if (service === child) failService(new Error(`Her ears stopped (code ${code ?? '?'}).`));
  });

  return ready;
}

function onLine(line: string): void {
  let message: { ready?: boolean; text?: string; error?: string };
  try {
    message = JSON.parse(line);
  } catch {
    console.log(`[ears] ${line}`);
    return;
  }

  if (message.ready) {
    isReady = true;
    resolveReady?.();
    resolveReady = rejectReady = null;
    return;
  }

  if (message.error && !isReady && !pending) {
    rejectReady?.(new Error(message.error));
    resolveReady = rejectReady = null;
    return;
  }

  if (pending) {
    const { resolve, timer } = pending;
    pending = null;
    clearTimeout(timer);
    resolve({
      ...(typeof message.text === 'string' ? { text: message.text } : {}),
      ...(typeof message.error === 'string' ? { error: message.error } : {}),
    });
  }
}

function failService(error: Error): void {
  const reject = rejectReady;
  const child = service;
  service = null;
  ready = null;
  isReady = false;
  resolveReady = rejectReady = null;
  reject?.(error);
  try {
    child?.kill(); // do not leave a half-started Whisper helper behind
  } catch {
    // It may have exited already.
  }
  if (pending) {
    clearTimeout(pending.timer);
    pending.resolve({ error: error.message });
    pending = null;
  }
}

function pythonPath(root: string): string {
  const local = process.platform === 'win32'
    ? join(root, '.venv', 'Scripts', 'python.exe')
    : join(root, '.venv', 'bin', 'python');
  if (existsSync(local)) return local;
  return process.platform === 'win32' ? 'python' : 'python3';
}
