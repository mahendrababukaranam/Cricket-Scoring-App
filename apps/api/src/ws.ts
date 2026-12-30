import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';

interface AuthedSocket extends WebSocket {
  userId?: string;
}

export class RealtimeSyncHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<AuthedSocket>>();

  constructor(server: Server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (socket: AuthedSocket, req) => {
      const url = new URL(req.url ?? '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      if (!token) {
        socket.close(4001, 'Missing auth token');
        return;
      }
      const payload = verifyToken(token);
      if (!payload) {
        socket.close(4003, 'Invalid auth token');
        return;
      }

      socket.userId = payload.sub;
      let set = this.rooms.get(payload.sub);
      if (!set) {
        set = new Set();
        this.rooms.set(payload.sub, set);
      }
      set.add(socket);

      socket.send(JSON.stringify({ type: 'connected', userId: payload.sub }));

      socket.on('close', () => {
        const room = this.rooms.get(payload.sub);
        if (room) {
          room.delete(socket);
          if (room.size === 0) this.rooms.delete(payload.sub);
        }
      });
    });
  }

  broadcastToUser(userId: string, event: { type: string; matchId?: string; data?: unknown }): void {
    const room = this.rooms.get(userId);
    if (!room) return;
    const message = JSON.stringify({ ...event, serverTimestamp: new Date().toISOString() });
    for (const socket of room) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(message);
      }
    }
  }
}
