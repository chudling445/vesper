# Vesper

One folder for Vesper. It contains three run modes that share the same avatar,
persona, and API keys.

## 1. Voice companion

The full app. She listens with Whisper, thinks with Ollama or OpenAI, speaks
with Fish Audio or GPT-SoVITS, and her VRM avatar lip-syncs on screen.

1. Double-click `Start Vesper Voice.bat`.
2. Open `http://127.0.0.1:8080` and click the page once to enable sound.
3. Use the chat box, or press the microphone button and talk.

The launcher uses the bundled `.venv`. If that is missing, it falls back to
`uv run main.py`. The full guide is in `README-voice.md`.

## 2. Watch stage

The co-watch web app. It has the two-column chat, the movie player, and
Vesper's eyes and head follow your pointer.

1. Double-click `Start Vesper Watch.bat`.
2. Open `http://127.0.0.1:3174`.
3. Press **Watch With Me** and choose a local video, or drop a video on the stage.

The full guide is in `README-web.md`.

## 3. Desktop mate

A small, transparent window that sits in a screen corner. Vesper stands above
a chat dock and answers with your local Ollama model. She speaks with Fish
Audio, and she can watch a movie with you and comment in her voice.

1. Install Node.js 22 or newer.
2. Run `npm install` once.
3. Run `npm run build` once, and after each code change.
4. Run `npm start`, or choose 3 in `Start Vesper.bat`.

The window stays on top. Drag the top edge to move her. The × hides her to
the tray. Click the tray icon to show her again. Right-click the tray icon to
quit. She remembers her corner.

Chat uses Ollama at `http://127.0.0.1:11434` and the model in
`character_config.yaml` (`llama3.2`). Start Ollama before you chat.

Her voice uses Fish Audio with the voice in `character_config.yaml`. It needs
`FISH_API_KEY` in `.env`. The key stays in the app's main process, never in the
page. The speaker button in the chat head turns her voice on or off. If the key
is missing, text chat still works.

### Movie night

1. Press the film button in the chat head.
2. Press **Choose a movie** and pick a video from this computer.
3. The film plays in the window. Vesper comments in her voice every minute or
   so, and the words appear in the chat.
4. Press **Say something** for a comment now, or **Leave** to return to her.

The film stays on this computer. Vesper cannot see or hear it; she reacts to
the moment and to what you tell her, and she asks what happened when she needs
to know. Movie night uses the same Ollama model and Fish Audio voice as chat.

### Talk to her

Press the mic button in the chat dock and talk. She records until you pause,
turns your speech into text, then answers in her voice. Press the mic again to
stop early.

Her ears use the local Whisper model in `.venv`, so no key is needed. The first
press starts the model; it takes a few seconds. She listens with the Windows
default microphone. If she hears nothing, set the right mic as the default in
Windows sound settings.

### Her face and her small habits

Her face follows her words: happy, shy, angry, sad, surprised, excited, or smug.
The face fades back to a small smile after a few seconds.

Click her body to poke her. She says a short line and changes her face. Poke
lines are text only; they do not use her voice or Fish Audio.

When the window is idle for six to eleven minutes, she may say one short line
on her own. Idle lines are text only. She does not speak them, so they cost
nothing.

If Windows blocks the Chromium sandbox in this folder, the launcher prints a
warning and retries without the sandbox. The app still uses context isolation
and a strict content security policy. A normal install folder does not need
this fallback.

## Files

| Path | What it is |
|---|---|
| `models/character.vrm` | Vesper's shared avatar. Keep it local; its license does not allow redistribution. |
| `model.vroid` | Editable VRoid source. Keep it local. |
| `llm-models/` | The local Ollama model store. Keep it local; do not delete it. |
| `character_config.yaml` | Her persona, voice, brain, and model path for the voice app. |
| `main.py`, `vesper/` | The voice app: speech, reply, voice, and page server. `vesper/listen_service.py` is her ears for the desktop app. |
| `client/` | The voice app's fullscreen VRM page. |
| `index.html`, `app.js`, `avatar.js`, `styles.css` | The watch stage page. |
| `server.mjs` | The watch stage server. |
| `electron/` | The desktop app: window, tray, protocol, Ollama chat, Fish Audio voice, and movie comments. |
| `renderer/` | The desktop app's page: avatar, chat dock, and styles. |
| `scripts/start-desktop.mjs` | Starts the desktop app and handles the Windows sandbox fallback. |
| `dist/` | Build output for the desktop app. |
| `.env` | Your keys. This file is ignored by git. |

## Notes

- The voice and watch apps use different ports: `8080` for the voice companion
  and `3174` for the watch stage. They can run at the same time. The desktop
  app uses no port.
- `llm-models/` holds the local Ollama models. Set `OLLAMA_MODELS` to
  `D:\Downloads\Vesper Chatbot\llm project\llm-models`. Do not delete that
  folder unless you move the models and update the variable.
- The desktop build is Phase 4: a small always-on-top window, the VRM avatar
  with moods, the chat dock, her Fish Audio voice, her local Whisper ears, movie
  night, poke and idle lines, the tray, and position memory.
