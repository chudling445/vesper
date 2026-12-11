# Changelog

## Desktop mate 0.1.0 — 2026-12-11

The corner window grows from a chat toy into a small companion.

### Phase 1 — the window

- A small, transparent, always-on-top window with the real VRM avatar, a chat dock below her, and the local Ollama model.
- Tray icon, hide instead of quit, remembered corner, and a launcher that retries without the Chromium sandbox when this folder blocks it.

### Phase 2 — her voice and movie night

- Fish Audio speaks every reply, with the key kept in the main process. The speaker button mutes her.
- Watch a film from this computer in the window. She comments every minute or so, on demand, and at the end, and the words show in the chat.

### Phase 3 — her ears

- Press the mic and talk. A local Whisper helper in `.venv` turns speech into text and the turn continues like typed chat. The helper starts once and stops with the app.

### Phase 4 — small habits

- Her face follows her words, then fades back to a smile.
- Click her to poke her: a short line, a new face, no voice cost.
- Every six to eleven idle minutes she may say one short line on her own. Text only.

### Fixes

- Long replies no longer cut off mid-word in her voice; the clip stops at a sentence end.
- A recording with no speech now answers `I didn't catch that`; before, the empty answer was lost and the page stayed on LISTENING.
- A failed Whisper start no longer leaves a second copy of the helper running.
- A picked video that cannot play now says so on the stage and offers the picker again, instead of leaving a black screen.
- Her movie comments no longer guess what the film shows or sounds like.
- Poke, idle, and movie lines keep their place and style after a restart.

## 1.1.2 — 2026-11-11

Idle motion that reads as human, plus the fixes found in the same pass.

### Avatar

- Breathing has a quicker inhale and a softer exhale instead of a plain sine wave, her weight shifts on two unrelated periods, and her chest counter-leans against her hips.
- Her head eases toward the cursor with a little lag instead of tracking it exactly, and breath now moves her arms and shoulders too.
- Lip sync and mouth shapes are smoothed with the frame delta, so her mouth moves the same at 30, 60 or 144 Hz.

### Fixes

- Screen readers no longer hear each caption twice: the visible line stays hidden from assistive tech while the live region announces it once.
- Link pages that are not UTF-8 (Shift-JIS, Latin-1) are decoded from their own `<meta charset>` instead of coming back as mojibake.
- A missing avatar file returns a clear 404 instead of a server error.
- Spoken-word counting no longer treats a stray `*` (as in "5 * 3") as the start of a stage direction.

### Packaging

- Project version bumped to 1.1.2.

## 1.1.1 — 2026-11-11

Links, fuller replies, and a wave that faces you.

### Links

- Send her a link and she opens the page, reads its text, and answers from it. Pages she cannot read are reported honestly instead of guessed at.
- Only public http(s) pages are fetched: loopback and private addresses are refused, redirects are checked one hop at a time, and each page is capped at 4,000 characters and 1.5 MB.

### Conversation

- She answers with real content instead of a giggle. The persona asks for two or three complete sentences, replies under eight spoken words are asked for once more, and one-line replies from the old transcript are left out of the prompt (the full history is still saved).
- Stage directions are stripped before speech, so the voice never reads asterisks. A stray `*` (as in "5 * 3") no longer swallows the words up to the next asterisk.

### Avatar

- Her greeting wave lifts the arm forward now, with the hand in front of her face instead of out at the edge of the frame.
- The “Pose” gesture actually puts both hands on her hips — the right arm was bending the wrong way, so it drifted to her chest while the left went to her shoulder. The bow now comes from her chest and waist instead of being a small nod.

### Packaging

- Project version bumped to 1.1.1.

## 1.1.0 — 2026-11-09

Captions, and a chat that stays quick as the history grows.

### Subtitles on the avatar page

- Spoken lines appear as captions, with each word lighting up in time with the real audio clock. Word timing is weighted by word length and punctuation, so short and long words both get a fair share of the line.
- Roleplay actions (`*smiles*`, `*sighs*`) and Markdown are removed before display, so captions read like speech. Bold text keeps its words instead of disappearing.
- Pipelined sentences no longer flicker between clips: the caption stays up until the next line actually starts, then the turn-end signal holds the last line for the configured time.
- Your own voice messages are captioned as “You” with their transcript while she thinks.
- Interrupting clears the caption immediately; a failed clip no longer leaves text on screen.
- Screen readers get the line once through a polite live region instead of hearing every highlighted word.
- Fixed a flash where the whole line appeared already spoken before the browser knew the clip length.

### Chat

- Only the last 20 messages are sent to the model with each turn. The full conversation is still saved to `chat_history.json`, but long histories no longer produce huge prompts and multi-minute replies.
- Replies are capped at 220 tokens, so one rambling answer cannot run away into thousands of tokens (and a long synthesized clip).

### Packaging

- Project version bumped to 1.1.0.
- Local development workspace (`.work/`) is ignored by git.

## 1.0.0

Initial local build: push-to-talk voice or typed chat, Faster-Whisper or Groq speech recognition, Ollama or OpenAI replies, GPT-SoVITS or Fish Audio voice, and a VRM avatar with lip sync, expressions, gestures and camera controls.
