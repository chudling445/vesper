import { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, net, protocol, screen } from 'electron';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { disposeEars, listenForSpeech } from './ears';
import { chatWithVesper, getInfo, idleLine, movieComment, type ChatMessage } from './ollama';
import { speak, voiceReady } from './tts';

const WIDTH = 360;
const HEIGHT = 600;
const MIN_WIDTH = 300;
const MIN_HEIGHT = 460;
const ROOT = app.getAppPath();
const captureArg = process.argv.find((arg) => arg.startsWith('--capture='))?.slice('--capture='.length);

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let saveTimer: NodeJS.Timeout | null = null;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'vesper',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(start);
}

async function start(): Promise<void> {
  protocol.handle('vesper', handleProtocol);
  await createWindow();
  createTray();
  app.on('activate', () => (win ? showWindow() : createWindow()));
}

async function handleProtocol(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    if (url.hostname === 'model' && url.pathname === '/character.vrm') {
      const file = join(ROOT, 'models', 'character.vrm');
      if (!existsSync(file)) return new Response('Avatar not found', { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    }
    return new Response('Not found', { status: 404 });
  } catch {
    return new Response('Bad request', { status: 400 });
  }
}

function statePath(): string {
  return join(app.getPath('userData'), 'window.json');
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    width: WIDTH,
    height: HEIGHT,
    x: area.x + area.width - WIDTH - 24,
    y: area.y + area.height - HEIGHT - 24,
  };
}

async function savedBounds() {
  try {
    const raw = JSON.parse(await readFile(statePath(), 'utf8'));
    if (![raw.x, raw.y, raw.width, raw.height].every(Number.isFinite)) return null;
    if (raw.width < MIN_WIDTH || raw.height < MIN_HEIGHT) return null;
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      raw.x < a.x + a.width - 60 && raw.x + raw.width > a.x + 60 &&
      raw.y < a.y + a.height - 60 && raw.y + raw.height > a.y + 60);
    return visible ? raw : null;
  } catch {
    return null;
  }
}

async function createWindow(): Promise<void> {
  const bounds = (await savedBounds()) || defaultBounds();
  win = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  win.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win?.show());
  win.on('move', scheduleSave);
  win.on('resize', scheduleSave);
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win?.hide();
  });
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('console-message', (event) => {
    console.log(`[renderer:${event.level}] ${event.message}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('RENDERER_GONE', details);
  });
  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error('LOAD_FAILED', code, description, url);
  });

  if (captureArg) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const image = await win?.webContents.capturePage();
          if (image) {
            const out = resolve(process.cwd(), captureArg);
            await writeFile(out, image.toPNG());
            console.log(`CAPTURED ${out}`);
          }
        } catch (error) {
          console.error('CAPTURE_FAILED', error);
        } finally {
          quitting = true;
          app.quit();
        }
      }, 5000);
    });
  }
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!win) return;
    const { x, y, width, height } = win.getBounds();
    mkdir(dirname(statePath()), { recursive: true })
      .then(() => writeFile(statePath(), JSON.stringify({ x, y, width, height })))
      .catch(() => {});
  }, 400);
}

function showWindow(): void {
  win?.show();
  win?.focus();
}

function createTray(): void {
  const iconPath = join(ROOT, 'client', 'icon-192.png');
  const icon = existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();

  tray = new Tray(icon);
  tray.setToolTip('Vesper');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Vesper', click: showWindow },
    { label: 'Hide Vesper', click: () => win?.hide() },
    { type: 'separator' },
    { label: 'Quit Vesper', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', () => (win?.isVisible() ? win.hide() : showWindow()));
}

function cleanMessages(messages: unknown, limit = 20): ChatMessage[] {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((message): message is ChatMessage => {
      if (!message || typeof message !== 'object') return false;
      const item = message as { role?: unknown; content?: unknown };
      return (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string';
    })
    .slice(-limit)
    .map((message) => ({ role: message.role, content: message.content.slice(0, 4000) }));
}

ipcMain.handle('app:info', async () => ({ ...(await getInfo()), voice: await voiceReady(ROOT) }));

ipcMain.handle('chat:send', async (_event, messages: unknown) => {
  const clean = cleanMessages(messages);

  if (!clean.length || clean[clean.length - 1].role !== 'user') {
    return { error: 'Send a message to start.' };
  }

  try {
    return { reply: await chatWithVesper(clean) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('voice:speak', async (_event, text: unknown) => {
  if (typeof text !== 'string' || !text.trim()) return { error: 'There is nothing to say.' };
  return speak(text.slice(0, 1200), ROOT);
});

ipcMain.handle('voice:listen', async () => listenForSpeech(ROOT));

ipcMain.handle('idle:line', async (_event, recent: unknown) => {
  try {
    return { reply: await idleLine(cleanMessages(recent, 4)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('movie:comment', async (_event, context: unknown) => {
  if (!context || typeof context !== 'object') return { error: 'Invalid movie context.' };
  const item = context as { title?: unknown; position?: unknown; duration?: unknown; recent?: unknown };
  const title = typeof item.title === 'string' ? item.title.slice(0, 120) : 'a movie';
  const position = Number.isFinite(item.position) ? Math.max(0, Number(item.position)) : 0;
  const duration = Number.isFinite(item.duration) ? Math.max(0, Number(item.duration)) : 0;

  try {
    return {
      reply: await movieComment({ title, position, duration, recent: cleanMessages(item.recent, 6) }),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.on('app:hide', () => win?.hide());

app.on('before-quit', () => {
  quitting = true;
  disposeEars();
});
app.on('window-all-closed', () => {
  if (quitting) app.quit();
});
