export {};

type ChatLine = { role: 'user' | 'assistant'; content: string };

declare global {
  interface Window {
    vesper?: {
      chat: (messages: ChatLine[]) => Promise<{ reply?: string; error?: string }>;
      speak: (text: string) => Promise<{ audio?: string; error?: string }>;
      listen: () => Promise<{ text?: string; error?: string }>;
      idle: (recent: ChatLine[]) => Promise<{ reply?: string; error?: string }>;
      movieComment: (context: {
        title: string;
        position: number;
        duration: number;
        recent: ChatLine[];
      }) => Promise<{ reply?: string; error?: string }>;
      info: () => Promise<{ model: string; url: string; voice: boolean }>;
      hide: () => void;
    };
  }
}
