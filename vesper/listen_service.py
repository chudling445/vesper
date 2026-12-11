"""Her ears for the desktop app.

The desktop app starts this once and sends one command per line:

    listen              record until you pause, then return the text
    transcribe <file>   return the text of a WAV file (for a quick check)
    quit                stop

Every answer is one JSON line on stdout. The normal log messages go to stderr,
so they never mix with the answers.

Run it by hand:  .venv/Scripts/python.exe -u -m vesper.listen_service
"""
import contextlib
import json
import sys
from pathlib import Path

from vesper import asr
from vesper.config import load_config


def main() -> int:
    cfg = load_config()
    try:
        with contextlib.redirect_stdout(sys.stderr):
            asr.check(cfg)  # loads Whisper once, then every command is quick
    except SystemExit as error:
        _emit({"error": str(error) or "Her ears could not start."})
        return 1
    except Exception as error:
        _emit({"error": f"Her ears could not start: {type(error).__name__}."})
        return 1

    _emit({"ready": True, "asr": cfg.get("asr", "local")})

    for line in sys.stdin:
        command = line.strip()
        if not command:
            continue
        if command in ("quit", "exit"):
            break
        if command == "listen":
            _listen(cfg)
        elif command.startswith("transcribe "):
            _transcribe_file(cfg, command.split(" ", 1)[1].strip())
        else:
            _emit({"error": "Unknown command."})
    return 0


def _listen(cfg):
    try:
        with contextlib.redirect_stdout(sys.stderr):
            wav = asr.listen()  # hands-free: stops after you pause
            if not wav:
                _emit({"text": ""})
                return
            text = asr.transcribe(wav, cfg)
    except Exception as error:
        _emit({"error": f"Speech recognition failed: {type(error).__name__}."})
        return
    _emit({"text": text.strip()})


def _transcribe_file(cfg, name):
    try:
        audio = Path(name).read_bytes()
        with contextlib.redirect_stdout(sys.stderr):
            text = asr.transcribe(audio, cfg, filename=Path(name).name, content_type="audio/wav")
    except Exception as error:
        _emit({"error": f"Speech recognition failed: {type(error).__name__}."})
        return
    _emit({"text": text.strip()})


def _emit(value):
    sys.stdout.write(json.dumps(value) + "\n")
    sys.stdout.flush()


if __name__ == "__main__":
    raise SystemExit(main())
