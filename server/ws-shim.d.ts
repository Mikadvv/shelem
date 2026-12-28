// Minimal ambient types for the `ws` package (the repo doesn't ship @types/ws).
// Only the surface we use in server/minigameWs.ts.
declare module 'ws' {
  export interface WebSocket {
    readyState: number;
    send(data: string): void;
    close(): void;
    terminate(): void;
    ping(): void;
    on(event: string, listener: (...args: any[]) => void): this;
  }
  export class WebSocketServer {
    constructor(options?: {
      noServer?: boolean;
      maxPayload?: number;
      perMessageDeflate?: boolean;
    });
    on(
      event: 'connection',
      listener: (ws: WebSocket, req: any) => void
    ): this;
    on(event: string, listener: (...args: any[]) => void): this;
    handleUpgrade(req: any, socket: any, head: any, cb: (ws: WebSocket) => void): void;
    emit(event: string, ...args: any[]): boolean;
    close(cb?: () => void): void;
  }
  export default WebSocketServer;
}
