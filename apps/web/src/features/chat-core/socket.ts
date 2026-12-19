import { io, type Socket } from 'socket.io-client';
import { BASE_URL, getAccessToken, refreshSession } from '../../shared/api/client';

// One Socket.IO connection to core-api per page (T063, spec 03 section 7). The handshake reads
// the current access token each time it connects, so a refreshed token is used on reconnect.
// An UNAUTHORIZED handshake triggers one refresh, then a reconnect.

export type ChatSocket = Pick<Socket, 'on' | 'off' | 'emit' | 'connected' | 'connect' | 'disconnect'> & {
  timeout(ms: number): { emitWithAck(event: string, payload: unknown): Promise<unknown> };
};

type Factory = () => ChatSocket;

let factory: Factory = () => {
  const s = io(BASE_URL.core, {
    path: '/socket.io',
    transports: ['websocket'],
    auth: (cb) => cb({ token: getAccessToken() ?? '' }),
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
  s.on('connect_error', (err) => {
    if (err.message !== 'UNAUTHORIZED') return;
    void refreshSession().then((ok) => {
      if (ok) s.connect();
    });
  });
  return s as unknown as ChatSocket;
};

let shared: ChatSocket | null = null;
let users = 0;

/** The page's socket; released when the last chat view unmounts. */
export function acquireSocket(): ChatSocket {
  shared ??= factory();
  users += 1;
  return shared;
}

export function releaseSocket(): void {
  users = Math.max(0, users - 1);
  if (users === 0 && shared) {
    shared.disconnect();
    shared = null;
  }
}

/** For tests: replace how the socket is made. */
export function setSocketFactory(f: Factory): void {
  factory = f;
  shared = null;
  users = 0;
}
