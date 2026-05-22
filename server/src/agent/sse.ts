import { Response } from 'express';

export class SSE {
  private res: Response;
  private closed = false;

  constructor(res: Response) {
    this.res = res;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('\n');

    res.on('close', () => {
      this.closed = true;
    });
  }

  send(event: string, data: any) {
    if (this.closed) return;
    this.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      this.res.end();
    }
  }

  get isClosed() {
    return this.closed;
  }
}

const sseClients = new Map<string, SSE>();

export function registerSSE(sessionId: string, sse: SSE) {
  sseClients.set(sessionId, sse);
}

export function unregisterSSE(sessionId: string) {
  const sse = sseClients.get(sessionId);
  if (sse) {
    sse.close();
    sseClients.delete(sessionId);
  }
}

export function broadcast(sessionId: string, event: string, data: any) {
  const sse = sseClients.get(sessionId);
  if (sse) {
    sse.send(event, data);
  }
}
