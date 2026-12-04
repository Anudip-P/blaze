export type Channel = 'fs' | 'term' | 'search' | 'lsp' | 'git' | 'config' | 'sys' | 'runner';

export interface RpcEvent {
  channel: Channel;
  event: string;
  data: unknown;
}

export interface Transport {
  connect(): Promise<void>;
  disconnect(): void;
  request<T = unknown>(channel: Channel, method: string, params?: Record<string, unknown>): Promise<T>;
  onEvent(handler: (ev: RpcEvent) => void): () => void;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

export interface BlazeDesktopBridge {
  getConnectionInfo?: () => Promise<{ port: number; token: string; workspace?: string; platform: string }>;
  createTerminal?: (opts: { cwd?: string; cols?: number; rows?: number }) => Promise<{
    id: string;
    cwd: string;
    shellName: string;
  }>;
  writeTerminal?: (id: string, data: string) => void;
  resizeTerminal?: (id: string, cols: number, rows: number) => void;
  killTerminal?: (id: string) => void;
  onTerminalEvent?: (cb: (event: { event: string; data: unknown }) => void) => () => void;
  minimize?: () => void;
  maximize?: () => void;
  toggleFullscreen?: () => void;
  isFullscreen?: () => Promise<boolean>;
  onFullscreenChange?: (cb: (fullscreen: boolean) => void) => () => void;
  close?: () => void;
  openFolderDialog?: () => Promise<string | null>;
  revealInOS?: (targetPath: string) => void;
  trashPath?: (targetPath: string) => Promise<boolean>;
  openTerminalAt?: (dirPath: string) => void;
  setTranslucency?: (enabled: boolean, isLight?: boolean) => void;
  platform?: string;
  versions?: {
    electron?: string;
    chrome?: string;
    node?: string;
    v8?: string;
    arch?: string;
  };
}

declare global {
  interface Window {
    blazeDesktop?: BlazeDesktopBridge;
  }
}

export class LocalTransport implements Transport {
  private ws: WebSocket | null = null;
  private pending = new Map<string, PendingCall>();
  private listeners = new Set<(ev: RpcEvent) => void>();
  private port = 0;
  private token = '';
  private connecting: Promise<void> | null = null;

  async resolveConnection(): Promise<{ port: number; token: string; workspace?: string }> {
    if (this.port && this.token) {
      return { port: this.port, token: this.token };
    }

    if (typeof window !== 'undefined' && window.blazeDesktop?.getConnectionInfo) {
      const info = await window.blazeDesktop.getConnectionInfo();
      this.port = info.port;
      this.token = info.token;
      return info;
    }

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      const qPort = url.searchParams.get('port');
      const qToken = url.searchParams.get('token');
      if (qToken) this.token = qToken;
      if (qPort) this.port = Number(qPort);
      else if (window.location.port) this.port = Number(window.location.port);
    }

    return { port: this.port, token: this.token };
  }

  async getConnectionDetails(): Promise<{ port: number; token: string }> {
    const { port, token } = await this.resolveConnection();
    return { port, token };
  }

  async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    if (this.connecting) return this.connecting;

    this.connecting = (async () => {
      const { port, token } = await this.resolveConnection();
      if (!port || !token) {
        throw new Error('Missing Blaze Core port or auth token');
      }

      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${encodeURIComponent(token)}`);
        this.ws = ws;

        ws.onopen = () => {
          this.connecting = null;
          resolve();
        };

        ws.onerror = () => {
          this.connecting = null;
          reject(new Error('Failed to connect to Blaze Core WebSocket'));
        };

        ws.onclose = () => {
          this.ws = null;
          for (const [, call] of this.pending) {
            call.reject(new Error('WebSocket closed'));
          }
          this.pending.clear();
        };

        ws.onmessage = (msg) => {
          try {
            const data = JSON.parse(String(msg.data));
            if (typeof data.id === 'string') {
              const call = this.pending.get(data.id);
              if (call) {
                this.pending.delete(data.id);
                if (data.ok) call.resolve(data.result);
                else call.reject(new Error(data.error || 'RPC error'));
              }
            } else if (data.channel && data.event) {
              for (const fn of this.listeners) {
                fn(data as RpcEvent);
              }
            }
          } catch {
            // Ignore malformed messages
          }
        };
      });
    })();

    return this.connecting;
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
  }

  async request<T = unknown>(
    channel: Channel,
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<T> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      await this.connect();
    }

    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
      });
      this.ws!.send(JSON.stringify({ id, channel, method, params }));
    });
  }

  onEvent(handler: (ev: RpcEvent) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }
}

export const rpc = new LocalTransport();
