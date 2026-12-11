import { app } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
type RequestMessage = ChatMessage | { role: 'system'; content: string };

export type MovieContext = {
  title: string;
  position: number;
  duration: number;
  recent: ChatMessage[];
};

type Config = {
  system_prompt?: string;
  model?: string;
  ollama?: { url?: string };
};

let config: Config | null = null;

async function loadConfig(): Promise<Config> {
  if (config) return config;
  const raw = await readFile(join(app.getAppPath(), 'character_config.yaml'), 'utf8');
  config = parseYaml(raw) as Config;
  return config;
}

export async function getInfo(): Promise<{ model: string; url: string }> {
  try {
    const cfg = await loadConfig();
    return {
      model: cfg.model || 'llama3.2',
      url: cfg.ollama?.url || 'http://127.0.0.1:11434',
    };
  } catch {
    return { model: 'llama3.2', url: 'http://127.0.0.1:11434' };
  }
}

export async function chatWithVesper(messages: ChatMessage[]): Promise<string> {
  const cfg = await loadConfig();
  const system = (cfg.system_prompt || '').trim();
  const prompt: RequestMessage[] = system ? [{ role: 'system', content: system }] : [];
  return request(cfg, [...prompt, ...messages], 260, 0.9);
}

/**
 * One short comment about the movie that is playing with her.
 * She cannot see the film, so she reacts to the moment and asks what happened.
 */
export async function movieComment(context: MovieContext): Promise<string> {
  const cfg = await loadConfig();
  const title = context.title || 'a movie';
  const minute = Math.max(0, Math.floor(context.position / 60));
  const total = context.duration > 0 ? Math.ceil(context.duration / 60) : 0;
  const system = [
    (cfg.system_prompt || '').trim(),
    `Right now you are watching "${title}" with senpai, near minute ${minute}${total ? ` of about ${total}` : ''}.`,
    'You cannot see or hear the film. Never describe its picture or its sound, and never guess them.',
    'React to the moment, tease senpai, or ask what just happened.',
    'Say one or two short spoken sentences, ten to thirty-five words, with an opinion or a question.',
    'Never invent plot details, and use no stage directions and no lists.',
  ]
    .filter(Boolean)
    .join('\n');

  return request(
    cfg,
    [
      { role: 'system', content: system },
      ...context.recent.slice(-6),
      { role: 'user', content: 'Comment on the film now, in one or two sentences.' },
    ],
    120,
    0.85,
  );
}

/**
 * One short line she says on her own while you are both idle.
 * The desktop page shows it as text; it does not speak it.
 */
export async function idleLine(recent: ChatMessage[]): Promise<string> {
  const cfg = await loadConfig();
  const system = [
    (cfg.system_prompt || '').trim(),
    'You are idling on senpai\'s desktop. Say one short unprompted line: a tease, a small observation, or a question.',
    'Six to eighteen words. No stage directions, no lists.',
  ]
    .filter(Boolean)
    .join('\n');

  return request(
    cfg,
    [
      { role: 'system', content: system },
      ...recent.slice(-4),
      { role: 'user', content: '(Say one short line.)' },
    ],
    60,
    0.9,
  );
}

async function request(
  cfg: Config,
  messages: RequestMessage[],
  maxTokens: number,
  temperature: number,
): Promise<string> {
  const base = (cfg.ollama?.url || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = cfg.model || 'llama3.2';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);

  try {
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Ollama answered ${response.status}. ${body.slice(0, 160)}`);
    }

    const data = (await response.json()) as any;
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('Ollama returned an empty reply.');
    return reply;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Ollama took too long to answer.');
    }
    if (error instanceof Error && /fetch failed|ECONNREFUSED/i.test(error.message)) {
      throw new Error('Ollama is not running. Start the Ollama app, then try again.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
