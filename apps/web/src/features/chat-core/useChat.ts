import { useCallback, useEffect, useRef, useState } from 'react';
import type { components } from '../../../../../packages/contracts/generated/ts/api';
import { api, ApiError } from '../../shared/api/client';
import { acquireSocket, releaseSocket, type ChatSocket } from './socket';

// Live chat state for one conversation (T063, shared with the agent desk T068).
// History: 30 per page, older on demand. Sending: optimistic, keyed by clientMessageId; while
// the socket is down the message waits in a queue and is resent with the same id once back,
// so the server stores it once (dedupe, spec 03 section 7).

export type Message = components['schemas']['Message'];
export type ChatItem = Message & { pending?: boolean; failed?: string };
export type Connection = 'connecting' | 'connected' | 'reconnecting';

const PAGE = 30;
export const BODY_MAX = 2000;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Newest last. Replaces a pending copy (same clientMessageId) or a known id; never duplicates. */
export function merge(list: ChatItem[], incoming: ChatItem[]): ChatItem[] {
  const out = [...list];
  for (const m of incoming) {
    const i = out.findIndex((x) => x.id === m.id || (!!m.clientMessageId && x.clientMessageId === m.clientMessageId && x.sender?.id === m.sender?.id));
    if (i >= 0) out[i] = { ...out[i], ...m, pending: m.pending ?? false, failed: m.failed };
    else out.push(m);
  }
  return out.sort((a, b) => (!!a.pending === !!b.pending ? a.createdAt.localeCompare(b.createdAt) : a.pending ? 1 : -1));
}

export interface ChatOptions {
  conversationId: string | null;
  me: { id: string; fullName: string; role: Message['senderRole'] };
}

export function useChat({ conversationId, me }: ChatOptions) {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [revoked, setRevoked] = useState(false);
  const socketRef = useRef<ChatSocket | null>(null);
  const queue = useRef<{ clientMessageId: string; body: string }[]>([]);
  const lastRead = useRef<string | null>(null);
  const flushing = useRef(false);

  // History.
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    setItems([]);
    setLoading(true);
    setError(null);
    setRevoked(false);
    api('get', `/conversations/${conversationId}/messages?limit=${PAGE}`)
      .then((page) => {
        if (cancelled) return;
        const p = page as { items: Message[]; hasMore: boolean };
        setItems((cur) => merge(cur, p.items));
        setHasMore(p.hasMore);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // 404: the chat is not this person's any more (the client moved to another agent, or an
        // escalation closed). Say that, not "Not found" over an empty chat.
        if (e instanceof ApiError && e.status === 404) setRevoked(true);
        else setError(e instanceof ApiError ? e.message : 'Something went wrong');
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const flush = useCallback(
    async (s: ChatSocket) => {
      // One sender at a time, in order, so a queued message is never sent twice in parallel.
      if (flushing.current) return;
      flushing.current = true;
      try {
      while (queue.current.length && s.connected) {
        const next = queue.current[0]!;
        let res: { ok?: boolean; id?: string; createdAt?: string; code?: string };
        try {
          res = (await s.timeout(5000).emitWithAck('message:send', { conversationId, ...next })) as typeof res;
        } catch {
          break; // no ack: keep it queued, try again on the next connect
        }
        queue.current.shift();
        if (res.ok && res.id) {
          setItems((cur) => {
            const mine = cur.find((x) => x.clientMessageId === next.clientMessageId && x.sender?.id === me.id);
            return mine ? merge(cur, [{ ...mine, id: res.id!, createdAt: res.createdAt!, pending: false }]) : cur;
          });
        } else {
          const reason = res.code === 'NO_AGENT_ASSIGNED' ? "You're waiting for an agent" : 'Not sent';
          setItems((cur) => cur.map((x) => (x.clientMessageId === next.clientMessageId && x.pending ? { ...x, failed: reason } : x)));
        }
      }
      } finally {
        flushing.current = false;
      }
    },
    [conversationId, me.id],
  );

  // Live connection.
  useEffect(() => {
    if (!conversationId) return;
    const s = acquireSocket();
    socketRef.current = s;
    const join = async () => {
      setConnection('connected');
      try {
        const res = (await s.timeout(5000).emitWithAck('conversation:join', { conversationId })) as { ok: boolean };
        if (!res.ok) setRevoked(true);
      } catch {
        // the next connect retries
      }
      void flush(s);
    };
    const onNew = (m: Message) => m.conversationId === conversationId && setItems((cur) => merge(cur, [m]));
    const onDown = () => setConnection('reconnecting');
    const onRevoked = (e: { conversationId: string }) => e.conversationId === conversationId && setRevoked(true);
    s.on('connect', join);
    s.on('disconnect', onDown);
    s.on('message:new', onNew);
    s.on('access_revoked', onRevoked);
    if (s.connected) void join();
    return () => {
      s.off('connect', join);
      s.off('disconnect', onDown);
      s.off('message:new', onNew);
      s.off('access_revoked', onRevoked);
      socketRef.current = null;
      releaseSocket();
    };
  }, [conversationId, flush]);

  const send = useCallback(
    (body: string) => {
      const text = body.trim();
      if (!conversationId || !text || text.length > BODY_MAX) return false;
      const clientMessageId = newId();
      const optimistic: ChatItem = {
        id: `local-${clientMessageId}`,
        conversationId,
        sender: { id: me.id, fullName: me.fullName },
        senderRole: me.role,
        kind: 'Text',
        body: text,
        clientMessageId,
        createdAt: new Date().toISOString(),
        attachment: null,
        pending: true,
      };
      setItems((cur) => [...cur, optimistic]);
      queue.current.push({ clientMessageId, body: text });
      const s = socketRef.current;
      if (s?.connected) void flush(s);
      return true;
    },
    [conversationId, me, flush],
  );

  /** Adds a message stored by another path (a file upload); the socket copy then merges into it. */
  const add = useCallback((m: Message) => setItems((cur) => merge(cur, [m])), []);

  // One page at a time: scrolling near the top fires many scroll events, and each one asked for the
  // same page. A failed page was an unhandled rejection; it now shows the error banner.
  const loadingOlder = useRef(false);
  const loadOlder = useCallback(async () => {
    const oldest = items.find((m) => !m.pending);
    if (!conversationId || !oldest || !hasMore || loadingOlder.current) return;
    loadingOlder.current = true;
    try {
      const page = (await api('get', `/conversations/${conversationId}/messages?limit=${PAGE}&before=${oldest.id}`)) as { items: Message[]; hasMore: boolean };
      setItems((cur) => merge(cur, page.items));
      setHasMore(page.hasMore);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "We couldn't load older messages. Try again.");
    } finally {
      loadingOlder.current = false;
    }
  }, [conversationId, hasMore, items]);

  // Mark read up to the newest stored message from the other side.
  useEffect(() => {
    if (!conversationId) return;
    const newest = [...items].reverse().find((m) => !m.pending && m.sender?.id !== me.id);
    if (!newest || newest.id === lastRead.current) return;
    lastRead.current = newest.id;
    void api('post', `/conversations/${conversationId}/read`, { body: { lastReadMessageId: newest.id } }).catch(() => {
      lastRead.current = null;
    });
  }, [items, conversationId, me.id]);

  return { items, hasMore, loading, error, connection, revoked, send, add, loadOlder, queued: () => queue.current.map((q) => ({ ...q })) };
}
