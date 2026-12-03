import fs from 'node:fs/promises';
import path from 'node:path';

export class LivePreviewServer {
  private server: ReturnType<typeof Bun.serve> | null = null;
  private rootPath = process.cwd();

  start(rootPath: string): { port: number; url: string } {
    this.rootPath = path.resolve(rootPath);
    if (this.server) {
      return { port: this.server.port ?? 0, url: `http://127.0.0.1:${this.server.port}/` };
    }

    const getRoot = () => this.rootPath;

    this.server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(req) {
        const url = new URL(req.url);
        const root = getRoot();
        let relPath = decodeURIComponent(url.pathname);
        if (relPath === '/') relPath = '/index.html';
        const candidate = path.resolve(root, `.${relPath}`);
        if (!candidate.startsWith(root)) {
          return new Response('Forbidden', { status: 403 });
        }
        try {
          const st = await fs.stat(candidate);
          if (st.isFile()) {
            return new Response(Bun.file(candidate));
          }
          if (st.isDirectory()) {
            const idx = path.join(candidate, 'index.html');
            const idxStat = await fs.stat(idx);
            if (idxStat.isFile()) {
              return new Response(Bun.file(idx));
            }
          }
        } catch {
          // Try .html fallback
          try {
            const htmlCandidate = `${candidate}.html`;
            const st = await fs.stat(htmlCandidate);
            if (st.isFile()) return new Response(Bun.file(htmlCandidate));
          } catch {
            // Not found
          }
        }
        return new Response('Not Found', { status: 404 });
      },
    });

    return { port: this.server.port ?? 0, url: `http://127.0.0.1:${this.server.port}/` };
  }

  setRoot(rootPath: string): void {
    this.rootPath = path.resolve(rootPath);
  }

  status(): { running: boolean; port: number | null; url: string | null } {
    if (!this.server) return { running: false, port: null, url: null };
    return {
      running: true,
      port: this.server.port ?? null,
      url: `http://127.0.0.1:${this.server.port}/`,
    };
  }

  stop(): void {
    if (this.server) {
      this.server.stop(true);
      this.server = null;
    }
  }
}
