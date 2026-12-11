import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('vesper', {
  chat: (messages: Array<{ role: 'user' | 'assistant'; content: string }>) =>
    ipcRenderer.invoke('chat:send', messages),
  speak: (text: string) => ipcRenderer.invoke('voice:speak', text),
  listen: () => ipcRenderer.invoke('voice:listen'),
  idle: (recent: Array<{ role: 'user' | 'assistant'; content: string }>) =>
    ipcRenderer.invoke('idle:line', recent),
  movieComment: (context: {
    title: string;
    position: number;
    duration: number;
    recent: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) => ipcRenderer.invoke('movie:comment', context),
  info: () => ipcRenderer.invoke('app:info'),
  hide: () => ipcRenderer.send('app:hide'),
});
