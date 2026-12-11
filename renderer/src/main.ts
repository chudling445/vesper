import './style.css';
import { createAvatar } from './avatar';

type ChatRole = 'user' | 'assistant';
type ChatKind = 'idle' | 'poke' | 'watching';
type ChatMessage = { role: ChatRole; content: string; kind?: ChatKind };

const STORAGE_KEY = 'vesper-mate-v1';
const MAX_HISTORY = 20;
const FIRST_COMMENT_MS = 12_000;
const COMMENT_MS = 42_000;
const COMMENT_SPREAD_MS = 42_000;

const messagesEl = document.querySelector<HTMLDivElement>('#messages')!;
const form = document.querySelector<HTMLFormElement>('#form')!;
const input = document.querySelector<HTMLTextAreaElement>('#input')!;
const sendButton = document.querySelector<HTMLButtonElement>('#send')!;
const micButton = document.querySelector<HTMLButtonElement>('#mic')!;
const modelChip = document.querySelector<HTMLElement>('#model-chip')!;
const closeButton = document.querySelector<HTMLButtonElement>('#close')!;
const loader = document.querySelector<HTMLElement>('#loader')!;
const voiceButton = document.querySelector<HTMLButtonElement>('#voice')!;

const movieButton = document.querySelector<HTMLButtonElement>('#movie')!;
const movieLayer = document.querySelector<HTMLElement>('#movie-layer')!;
const moviePlayer = document.querySelector<HTMLVideoElement>('#movie-player')!;
const movieStart = document.querySelector<HTMLElement>('#movie-start')!;
const moviePick = document.querySelector<HTMLButtonElement>('#movie-pick')!;
const movieError = document.querySelector<HTMLElement>('#movie-error')!;
const movieFile = document.querySelector<HTMLInputElement>('#movie-file')!;
const movieReact = document.querySelector<HTMLButtonElement>('#movie-react')!;
const movieExit = document.querySelector<HTMLButtonElement>('#movie-exit')!;

const bridge = window.vesper ?? {
  chat: async () => ({ error: 'Open this page inside the Vesper desktop app.' }),
  speak: async () => ({ error: 'Open this page inside the Vesper desktop app.' }),
  listen: async () => ({ error: 'Open this page inside the Vesper desktop app.' }),
  idle: async () => ({ error: 'Open this page inside the Vesper desktop app.' }),
  movieComment: async () => ({ error: 'Open this page inside the Vesper desktop app.' }),
  info: async () => ({ model: 'local', url: '', voice: false }),
  hide: () => {},
};

const avatar = createAvatar(
  document.querySelector<HTMLCanvasElement>('#avatar-canvas')!,
  () => {
    loader.classList.add('hidden');
  },
  () => poke(),
);

let messages: ChatMessage[] = loadMessages();
let busy = false;
let listening = false;
let voiceOn = true;
let voiceWarned = false;
let audio: HTMLAudioElement | null = null;

let movieActive = false;
let movieTimer = 0;
let movieTalking = false;
let movieUrl = '';
let movieName = '';

let moodTimer = 0;
let idleTimer = 0;
let lastPoke = 0;
let lastPokeLine = '';

// Her face follows her words. First mood with a matching phrase wins.
const MOOD_WORDS: Array<[string, string[]]> = [
  ['angry', ['hmph', 'baka', 'idiot', 'shut up', 'glare', 'annoying', 'tch', 'pout']],
  ['sad', ['*sighs*', 'lonely', "i'm sorry", 'i am sorry', 'cry', 'sad']],
  ['shy', ['blush', 'embarrass', 'kyaa', 'fluster', 'pervert', "don't look"]],
  ['surprised', ['wow', 'whoa', 'no way', 'really?', '*gasps*', '*gasp*', '?!', '!!']],
  ['excited', ['yay', 'excited', '*bounces*', "can't wait", "let's go", 'amazing', 'woohoo']],
  ['smug', ['obviously', 'smirk', 'naturally', 'as expected', 'of course i']],
  ['happy', ['haha', 'hehe', 'giggle', '*winks*', 'love', 'cute', 'great']],
];

const POKES = [
  'Hey! I’m right here, senpai.',
  'Poking me? Bold move.',
  'Hmm? Need something?',
  'Careful. I bite.',
  'Yes? I’m listening.',
  'That tickles, you know.',
];

const IDLE_MS = 6 * 60_000;
const IDLE_SPREAD_MS = 5 * 60_000;

function loadMessages(): ChatMessage[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved)
      ? saved
          .filter((item) => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string')
          .map((item) => ({
            role: item.role as ChatRole,
            content: item.content as string,
            ...(['idle', 'poke', 'watching'].includes(item.kind)
              ? { kind: item.kind as ChatKind }
              : {}),
          }))
          .slice(-MAX_HISTORY)
      : [];
  } catch {
    return [];
  }
}

function saveMessages(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_HISTORY)));
  } catch {
    // Local storage can be unavailable; the chat still works for this session.
  }
}

function append(role: ChatRole, content: string, extraClass = ''): HTMLDivElement {
  const bubble = document.createElement('div');
  bubble.className = `msg ${role}${extraClass ? ` ${extraClass}` : ''}`;
  bubble.textContent = content;
  messagesEl.append(bubble);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return bubble;
}

function render(): void {
  messagesEl.replaceChildren();
  if (!messages.length) {
    append('assistant', 'Well? Don’t keep me waiting.');
    return;
  }
  for (const message of messages) append(message.role, message.content, message.kind || '');
}

function setBusy(value: boolean): void {
  busy = value;
  input.disabled = value;
  sendButton.disabled = value;
  micButton.disabled = value;
}

/** Press the mic: record until you pause, then send what she heard. */
async function listenToUser(): Promise<void> {
  if (listening || busy) return;
  stopVoice();
  listening = true;
  const chip = modelChip.textContent;
  micButton.classList.add('listening');
  micButton.setAttribute('aria-pressed', 'true');
  micButton.title = 'Listening… talk to her';
  modelChip.textContent = 'LISTENING';

  try {
    const result = await bridge.listen();
    if (result.error) {
      append('assistant', result.error, 'error');
    } else if (!result.text) {
      append('assistant', 'I didn’t catch that. Try again.', 'error');
    } else {
      await sendMessage(result.text);
    }
  } catch (error) {
    append('assistant', error instanceof Error ? error.message : 'Her ears did not answer.', 'error');
  } finally {
    listening = false;
    noteActivity();
    micButton.classList.remove('listening');
    micButton.setAttribute('aria-pressed', 'false');
    micButton.title = 'Talk to Vesper';
    if (modelChip.textContent === 'LISTENING') modelChip.textContent = chip || 'LOCAL';
  }
}

function stopVoice(): void {
  if (audio) {
    audio.pause();
    audio.src = '';
    audio = null;
  }
  avatar.setSpeaking(false);
}

/** Speak her line and move her mouth until the clip ends. */
async function say(text: string): Promise<void> {
  stopVoice();
  if (!voiceOn) {
    avatar.setSpeaking(true, Math.min(4500, 900 + text.length * 25));
    return;
  }

  const result = await bridge.speak(text);
  if (result.error || !result.audio) {
    avatar.setSpeaking(true, Math.min(4500, 900 + text.length * 25));
    if (!voiceWarned) {
      voiceWarned = true;
      voiceButton.classList.add('off');
      append('assistant', result.error || 'Her voice is not available right now.', 'error');
    }
    return;
  }

  const player = new Audio(result.audio);
  audio = player;
  const done = (): void => {
    if (audio !== player) return;
    audio = null;
    avatar.setSpeaking(false);
  };
  player.addEventListener('ended', done);
  player.addEventListener('error', done);
  avatar.setSpeaking(true, 60_000);
  try {
    await player.play();
  } catch {
    done();
  }
}

function moodOf(text: string): string {
  const low = text.toLowerCase();
  for (const [name, words] of MOOD_WORDS) {
    if (words.some((word) => low.includes(word))) return name;
  }
  return 'happy';
}

/** Wear a mood for a while, then return to her small resting smile. */
function showMood(mood: string, ms = 9000): void {
  avatar.setMood(mood);
  if (moodTimer) window.clearTimeout(moodTimer);
  moodTimer = window.setTimeout(() => avatar.setMood('happy'), ms);
}

/** A click on her body is a poke: a short line, a new face. Not spoken. */
function poke(): void {
  const now = performance.now();
  if (now - lastPoke < 1200 || movieActive) return;
  lastPoke = now;
  const choices = POKES.filter((line) => line !== lastPokeLine);
  const line = choices[Math.floor(Math.random() * choices.length)] || POKES[0];
  lastPokeLine = line;
  messages.push({ role: 'assistant', content: line, kind: 'poke' });
  messages = messages.slice(-MAX_HISTORY);
  saveMessages();
  append('assistant', line, 'poke');
  showMood(['smug', 'surprised', 'happy'][Math.floor(Math.random() * 3)], 3500);
  noteActivity();
}

function noteActivity(): void {
  if (idleTimer) window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => void runIdle(), IDLE_MS + Math.random() * IDLE_SPREAD_MS);
}

/** Now and then she says one short line on her own. Text only, never spoken. */
async function runIdle(): Promise<void> {
  if (busy || listening || movieActive || document.hidden) {
    noteActivity();
    return;
  }
  try {
    const result = await bridge.idle(messages.slice(-6));
    if (result.reply && !busy && !listening && !movieActive) {
      messages.push({ role: 'assistant', content: result.reply, kind: 'idle' });
      messages = messages.slice(-MAX_HISTORY);
      saveMessages();
      append('assistant', result.reply, 'idle');
      showMood(moodOf(result.reply));
    }
  } catch {
    // Silence is fine when she has nothing to say.
  } finally {
    noteActivity();
  }
}

async function sendMessage(raw: string): Promise<void> {
  const content = raw.trim();
  if (!content || busy) return;

  stopVoice();
  noteActivity();
  messages.push({ role: 'user', content });
  messages = messages.slice(-MAX_HISTORY);
  saveMessages();
  render();
  input.value = '';
  input.style.height = 'auto';
  setBusy(true);
  const typing = append('assistant', '···', 'typing');

  try {
    const result = await bridge.chat(messages.slice(-MAX_HISTORY));
    typing.remove();
    if (result.error || !result.reply) {
      append('assistant', result.error || 'Something got in the way. Try again.', 'error');
      modelChip.textContent = 'OFFLINE';
    } else {
      messages.push({ role: 'assistant', content: result.reply });
      messages = messages.slice(-MAX_HISTORY);
      saveMessages();
      append('assistant', result.reply);
      showMood(moodOf(result.reply));
      await say(result.reply);
    }
  } catch (error) {
    typing.remove();
    append('assistant', error instanceof Error ? error.message : 'Something got in the way.', 'error');
    modelChip.textContent = 'OFFLINE';
  } finally {
    setBusy(false);
    input.focus();
  }
}

/* ── Movie night ───────────────────────────────────────────────
   The film stays on this computer. She cannot see it, so she reacts
   to the moment and to what senpai says, and speaks her lines. */

function enterMovie(): void {
  movieActive = true;
  document.body.classList.add('movie-mode');
  movieButton.classList.add('on');
  if (!moviePlayer.getAttribute('src')) movieStart.hidden = false;
}

function leaveMovie(): void {
  movieActive = false;
  document.body.classList.remove('movie-mode');
  movieButton.classList.remove('on');
  stopCommentTimer();
  moviePlayer.pause();
  moviePlayer.removeAttribute('src');
  moviePlayer.load();
  if (movieUrl) {
    URL.revokeObjectURL(movieUrl);
    movieUrl = '';
  }
  movieName = '';
  movieStart.hidden = false;
  stopVoice();
}

function loadMovie(file: File): void {
  stopVoice();
  stopCommentTimer();
  if (movieUrl) URL.revokeObjectURL(movieUrl);
  movieName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[._]+/g, ' ')
      .trim() || 'this movie';
  movieUrl = URL.createObjectURL(file);
  movieError.textContent = '';
  moviePlayer.src = movieUrl;
  movieStart.hidden = true;
  void moviePlayer.play().catch(() => {});
  scheduleComment(FIRST_COMMENT_MS + Math.random() * 8_000);
}

function scheduleComment(delay = COMMENT_MS + Math.random() * COMMENT_SPREAD_MS): void {
  stopCommentTimer();
  if (!movieActive) return;
  movieTimer = window.setTimeout(() => {
    movieTimer = 0;
    void requestComment();
  }, delay);
}

function stopCommentTimer(): void {
  if (movieTimer) {
    window.clearTimeout(movieTimer);
    movieTimer = 0;
  }
}

async function requestComment(allowPaused = false): Promise<void> {
  if (!movieActive || movieTalking || !moviePlayer.getAttribute('src')) return;
  if (!allowPaused && moviePlayer.paused) return;
  if (busy) {
    scheduleComment(15_000);
    return;
  }

  movieTalking = true;
  try {
    const result = await bridge.movieComment({
      title: movieName,
      position: Math.floor(moviePlayer.currentTime || 0),
      duration: Number.isFinite(moviePlayer.duration) ? Math.floor(moviePlayer.duration) : 0,
      recent: messages.slice(-6),
    });
    if (result.reply) {
      messages.push({ role: 'assistant', content: result.reply, kind: 'watching' });
      messages = messages.slice(-MAX_HISTORY);
      saveMessages();
      append('assistant', result.reply, 'watching');
      showMood(moodOf(result.reply));
      await say(result.reply);
    }
  } catch {
    // A failed comment stays quiet; the movie and the chat still work.
  } finally {
    movieTalking = false;
    if (movieActive && !moviePlayer.paused && !moviePlayer.ended) scheduleComment();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void sendMessage(input.value);
});

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 76)}px`;
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

closeButton.addEventListener('click', () => bridge.hide());

micButton.addEventListener('click', () => {
  void listenToUser();
});

voiceButton.addEventListener('click', () => {
  voiceOn = !voiceOn;
  voiceButton.classList.toggle('off', !voiceOn);
  voiceButton.setAttribute('aria-pressed', String(voiceOn));
  if (!voiceOn) stopVoice();
});

movieButton.addEventListener('click', () => {
  if (movieActive) leaveMovie();
  else enterMovie();
});

moviePick.addEventListener('click', () => movieFile.click());

movieFile.addEventListener('change', () => {
  const file = movieFile.files?.[0];
  if (!file) return;
  if (!movieActive) enterMovie();
  loadMovie(file);
});

moviePlayer.addEventListener('play', () => {
  if (movieActive && !movieTimer) scheduleComment();
});

moviePlayer.addEventListener('pause', () => {
  if (!moviePlayer.ended) stopCommentTimer();
});

moviePlayer.addEventListener('ended', () => {
  stopCommentTimer();
  void requestComment(true);
});

// A bad or unsupported file must say so instead of showing a black stage.
moviePlayer.addEventListener('error', () => {
  if (!movieActive || !moviePlayer.getAttribute('src')) return;
  stopCommentTimer();
  movieError.textContent =
    moviePlayer.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
      ? 'That file is not a video this app can play. Use an MP4 (H.264) or a WebM file.'
      : 'That file did not play. Try another MP4 or WebM file.';
  movieStart.hidden = false;
});

movieReact.addEventListener('click', () => {
  stopCommentTimer();
  void requestComment(true);
});

movieExit.addEventListener('click', () => {
  leaveMovie();
});

movieLayer.addEventListener('click', (event) => {
  if (event.target === movieLayer) moviePick.focus();
});

bridge
  .info()
  .then((info) => {
    modelChip.textContent = info.model;
    if (!info.voice) {
      voiceOn = false;
      voiceButton.classList.add('off');
      voiceButton.setAttribute('aria-pressed', 'false');
      voiceButton.title = 'Add FISH_API_KEY to .env to hear her voice';
    }
  })
  .catch(() => {
    modelChip.textContent = 'LOCAL';
  });

render();
noteActivity();
