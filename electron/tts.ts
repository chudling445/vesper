import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

type Voice = { key: string; voiceId: string; model: string };

type Config = {
  fish?: { voice_id?: string; model?: string };
};

const MAX_CHARS = 600;
const TIMEOUT_MS = 45_000;

/**
 * Her voice, from Fish Audio, the same service the voice app uses.
 * Runs in the main process only, so FISH_API_KEY never reaches the page.
 */
export async function speak(text: string, root: string): Promise<{ audio?: string; error?: string }> {
  const spoken = trimForSpeech(text);
  if (!spoken) return { error: 'There is nothing to say.' };

  let voice: Voice;
  try {
    voice = await loadVoice(root);
  } catch {
    return { error: 'Her voice settings could not be read.' };
  }
  if (!voice.key) {
    return { error: 'Add FISH_API_KEY to .env to hear her voice.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${voice.key}`,
        model: voice.model,
      },
      body: JSON.stringify({
        text: spoken,
        format: 'mp3',
        ...(voice.voiceId ? { reference_id: voice.voiceId } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 140);
      return { error: `Fish Audio answered ${response.status}. ${detail}`.trim() };
    }

    const data = Buffer.from(await response.arrayBuffer());
    if (!data.length) return { error: 'Fish Audio returned an empty clip.' };
    return { audio: `data:audio/mpeg;base64,${data.toString('base64')}` };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { error: 'Fish Audio took too long to answer.' };
    }
    if (error instanceof Error && /fetch failed|ENOTFOUND|ECONNREFUSED/i.test(error.message)) {
      return { error: 'Fish Audio is not reachable. Check the internet connection.' };
    }
    return { error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

export async function voiceReady(root: string): Promise<boolean> {
  try {
    return Boolean((await loadVoice(root)).key);
  } catch {
    return false;
  }
}

async function loadVoice(root: string): Promise<Voice> {
  const [env, raw] = await Promise.all([
    readFile(join(root, '.env'), 'utf8').catch(() => ''),
    readFile(join(root, 'character_config.yaml'), 'utf8'),
  ]);
  const cfg = parseYaml(raw) as Config;
  return {
    key: parseEnv(env).FISH_API_KEY || '',
    voiceId: cfg.fish?.voice_id || '',
    model: cfg.fish?.model || 's2.1-pro',
  };
}

function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at < 1) continue;
    const key = trimmed.slice(0, at).trim();
    let value = trimmed.slice(at + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

/**
 * Drop *stage directions* before speaking, the same rule as vesper/tts.py,
 * so she never reads the asterisks out loud.
 */
/**
 * Keep the clip under the limit, but stop at the end of a sentence when we can,
 * so a long reply does not end in the middle of a word.
 */
function trimForSpeech(text: string): string {
  const spoken = cleanForSpeech(text);
  if (spoken.length <= MAX_CHARS) return spoken;
  const cut = spoken.slice(0, MAX_CHARS);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end > MAX_CHARS * 0.5) return cut.slice(0, end + 1);
  const space = cut.lastIndexOf(' ');
  return space > 0 ? `${cut.slice(0, space).replace(/[,;:]$/, '')}…` : cut;
}

export function cleanForSpeech(text: string): string {
  let spoken = text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  spoken = spoken.replace(/(?<![\w*])\*([^*\n]{1,90})\*(?![\w*])/g, ' ');
  spoken = spoken.replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
  return spoken || '...';
}
