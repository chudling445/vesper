const form = document.querySelector('#chat-form');
const input = document.querySelector('#message-input');
const messagesEl = document.querySelector('#messages');
const sendButton = document.querySelector('#send-button');
const connectionLabel = document.querySelector('#connection-label');
const welcomeCard = document.querySelector('#welcome-card');
const themeDock = document.querySelector('#theme-dock');
const themeToggle = document.querySelector('#theme-toggle');
const themeMenu = document.querySelector('#theme-menu');
const themeName = document.querySelector('#theme-name');
const STORAGE_KEY = 'vesper-chat-v1';
const THEME_KEY = 'vesper-theme-v1';
const MAX_HISTORY = 24;
const THEMES = [
  { id: 'velvet', name: 'Velvet' },
  { id: 'petal', name: 'Petal' },
  { id: 'moonstone', name: 'Moonstone' },
  { id: 'jade', name: 'Jade' },
];

let messages = loadMessages();
let isSending = false;
let mouthTimer = 0;

function applyTheme(themeId) {
  const selected = THEMES.find((theme) => theme.id === themeId) || THEMES[0];
  document.body.dataset.theme = selected.id;
  themeName.textContent = selected.name.toUpperCase();
  document.querySelectorAll('[data-theme-option]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.themeOption === selected.id));
  });
  try { localStorage.setItem(THEME_KEY, selected.id); } catch { /* The visual theme still applies for this page. */ }
}

function closeThemeMenu() {
  themeMenu.hidden = true;
  themeToggle.setAttribute('aria-expanded', 'false');
}

try { applyTheme(localStorage.getItem(THEME_KEY) || 'velvet'); } catch { applyTheme('velvet'); }

themeToggle.addEventListener('click', () => {
  const willOpen = themeMenu.hidden;
  themeMenu.hidden = !willOpen;
  themeToggle.setAttribute('aria-expanded', String(willOpen));
});

document.querySelectorAll('[data-theme-option]').forEach((button) => {
  button.addEventListener('click', () => {
    applyTheme(button.dataset.themeOption);
    closeThemeMenu();
  });
});

document.addEventListener('click', (event) => {
  if (!themeDock.contains(event.target)) closeThemeMenu();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeThemeMenu();
  if (event.key.toLowerCase() !== 't' || event.ctrlKey || event.metaKey || event.altKey) return;
  const tag = event.target?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
  const currentIndex = THEMES.findIndex((theme) => theme.id === document.body.dataset.theme);
  applyTheme(THEMES[(currentIndex + 1) % THEMES.length].id);
  closeThemeMenu();
});

function loadMessages() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((m) => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveMessages() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_HISTORY)));
}

function makeMessage(role, content, extraClass = '') {
  const row = document.createElement('div');
  row.className = `message ${role}${extraClass ? ` ${extraClass}` : ''}`;
  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = role === 'assistant' ? '✦' : 'Y';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = content;
  row.append(avatar, bubble);
  return row;
}

function render() {
  messagesEl.replaceChildren();
  if (!messages.length) {
    messagesEl.append(welcomeCard);
    welcomeCard.hidden = false;
  } else {
    welcomeCard.hidden = true;
    for (const message of messages) messagesEl.append(makeMessage(message.role, message.content));
  }
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setSending(sending) {
  isSending = sending;
  sendButton.disabled = sending;
  input.disabled = sending;
  connectionLabel.textContent = sending ? 'VESPER IS THINKING…' : 'READY WHEN YOU ARE';
}

async function sendMessage(text) {
  const content = text.trim();
  if (!content || isSending) return;

  messages.push({ role: 'user', content });
  messages = messages.slice(-MAX_HISTORY);
  saveMessages();
  render();
  input.value = '';
  input.style.height = 'auto';
  setSending(true);

  const typing = makeMessage('assistant', '···', 'typing');
  messagesEl.append(typing);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  window.setAvatarSpeaking?.(false);

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages.slice(-MAX_HISTORY), watching: document.body.classList.contains('watch-mode') }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('The model returned an empty reply. Try again.');
    messages.push({ role: 'assistant', content: data.reply.trim() });
    messages = messages.slice(-MAX_HISTORY);
    saveMessages();
    window.setAvatarSpeaking?.(true);
    window.clearTimeout(mouthTimer);
    mouthTimer = window.setTimeout(() => window.setAvatarSpeaking?.(false), Math.min(5000, Math.max(1600, data.reply.length * 24)));
  } catch (error) {
    window.setAvatarSpeaking?.(false);
    messages.push({ role: 'assistant', content: `Hmm, something got in the way: ${error.message}` });
    messages = messages.slice(-MAX_HISTORY);
    saveMessages();
    connectionLabel.textContent = 'CHECK YOUR CONNECTION';
    connectionLabel.classList.add('error-note');
    window.setTimeout(() => connectionLabel.classList.remove('error-note'), 3500);
  } finally {
    setSending(false);
    render();
    input.focus();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 128)}px`;
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll('.suggestion').forEach((button) => {
  button.addEventListener('click', () => sendMessage(button.textContent));
});

document.querySelector('#clear-chat').addEventListener('click', () => {
  if (isSending) return;
  messages = [];
  saveMessages();
  render();
  input.focus();
});

const modelFolderButton = document.querySelector('#open-model-folder');
modelFolderButton.addEventListener('click', async () => {
  const label = modelFolderButton.querySelector('span');
  const original = label.textContent;
  label.textContent = 'OPENING FOLDER…';
  modelFolderButton.disabled = true;
  try {
    const response = await fetch('/api/open-model-folder', { method: 'POST' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Could not open the folder.');
    label.textContent = 'FOLDER OPENED';
  } catch {
    label.textContent = 'OPEN IT IN DOWNLOADS';
  } finally {
    window.setTimeout(() => {
      label.textContent = original;
      modelFolderButton.disabled = false;
    }, 2200);
  }
});

/* Co-watch mode: play a local movie on the stage and let Vesper watch it. */
const sceneElement = document.querySelector('#scene');
const watchButton = document.querySelector('#watch-movie');
const moviePlayer = document.querySelector('#movie-player');
const movieDrop = document.querySelector('#movie-drop');
const movieFile = document.querySelector('#movie-file');
const moviePick = document.querySelector('#movie-pick');
const movieNew = document.querySelector('#movie-new');
const movieExit = document.querySelector('#movie-exit');
const movieDropError = document.querySelector('#movie-drop-error');
const watchCaption = document.querySelector('#watch-caption');
let movieUrl = '';

function updateMovieCaption() {
  if (!moviePlayer.getAttribute('src')) {
    watchCaption.textContent = 'DROP A MOVIE INTO THE STAGE';
  } else if (moviePlayer.ended) {
    watchCaption.textContent = 'THE MOVIE ENDED · VESPER IS STILL HERE';
  } else if (moviePlayer.paused) {
    watchCaption.textContent = 'VESPER IS WAITING FOR YOU TO PRESS PLAY';
  } else {
    watchCaption.textContent = 'VESPER IS WATCHING WITH YOU';
  }
}

function updateMovieDrop() {
  const watching = document.body.classList.contains('watch-mode');
  movieDrop.hidden = !watching || Boolean(movieUrl);
}

function setWatchMode(on) {
  document.body.classList.toggle('watch-mode', on);
  if (!on) moviePlayer.pause();
  updateMovieDrop();
  updateMovieCaption();
}

function isVideo(file) {
  return Boolean(file) && ((file.type || '').startsWith('video/') || /\.(mp4|m4v|webm|ogv|ogg|mov|mkv)$/i.test(file.name || ''));
}

function openMovie(file) {
  if (!isVideo(file)) {
    movieDropError.textContent = 'That file is not a video. Try an MP4 or WebM file.';
    if (document.body.classList.contains('watch-mode')) movieDrop.hidden = false;
    return;
  }
  if (movieUrl) URL.revokeObjectURL(movieUrl);
  movieUrl = URL.createObjectURL(file);
  movieDropError.textContent = '';
  moviePlayer.src = movieUrl;
  setWatchMode(true);
  moviePlayer.play().catch(() => updateMovieCaption());
}

function chooseMovie() {
  movieFile.click();
}

watchButton.addEventListener('click', () => {
  if (!movieUrl) {
    chooseMovie();
    return;
  }
  const watching = !document.body.classList.contains('watch-mode');
  setWatchMode(watching);
  if (watching) moviePlayer.play().catch(() => updateMovieCaption());
});
moviePick.addEventListener('click', chooseMovie);
movieNew.addEventListener('click', chooseMovie);
movieExit.addEventListener('click', () => setWatchMode(false));
movieFile.addEventListener('change', () => {
  const file = movieFile.files?.[0];
  if (file) openMovie(file);
  movieFile.value = '';
});
moviePlayer.addEventListener('play', updateMovieCaption);
moviePlayer.addEventListener('pause', updateMovieCaption);
moviePlayer.addEventListener('ended', updateMovieCaption);
moviePlayer.addEventListener('error', () => {
  movieDropError.textContent = 'This video did not play. Try an MP4 or WebM file.';
  if (movieUrl) URL.revokeObjectURL(movieUrl);
  movieUrl = '';
  moviePlayer.removeAttribute('src');
  moviePlayer.load();
  movieDrop.hidden = false;
  updateMovieCaption();
});

for (const type of ['dragenter', 'dragover']) {
  sceneElement.addEventListener(type, (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    sceneElement.classList.add('movie-drop-active');
  });
}
sceneElement.addEventListener('dragleave', (event) => {
  if (!sceneElement.contains(event.relatedTarget)) sceneElement.classList.remove('movie-drop-active');
});
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => {
  event.preventDefault();
  sceneElement.classList.remove('movie-drop-active');
  const file = event.dataTransfer?.files?.[0];
  if (file) openMovie(file);
});

render();
