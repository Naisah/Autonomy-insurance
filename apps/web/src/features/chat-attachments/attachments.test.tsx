// T063b chat attachments on the web: checks before upload, server reasons, progress then a chip,
// image preview and PDF download from an object URL, disabled while waiting. Socket and network are fakes.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatView } from '../chat-core/ChatView';
import { setSocketFactory, type ChatSocket } from '../chat-core/socket';
import type { Message } from '../chat-core/useChat';
import { checkFile, SIZE_MESSAGE, TYPE_MESSAGE } from './files';

type Handler = (...args: unknown[]) => void;
class FakeSocket {
  connected = true;
  handlers = new Map<string, Set<Handler>>();
  on(e: string, h: Handler) {
    (this.handlers.get(e) ?? this.handlers.set(e, new Set()).get(e)!).add(h);
    return this;
  }
  off(e: string, h: Handler) {
    this.handlers.get(e)?.delete(h);
    return this;
  }
  fire(e: string, ...args: unknown[]) {
    for (const h of [...(this.handlers.get(e) ?? [])]) h(...args);
  }
  emit() {
    return this;
  }
  timeout() {
    return { emitWithAck: async () => ({ ok: true }) };
  }
  connect() {
    return this;
  }
  disconnect() {
    return this;
  }
}

interface Sent {
  url: string;
  form: FormData;
  headers: Record<string, string>;
}
let sent: Sent[];
let respond: (x: FakeXhr) => void;

class FakeXhr {
  status = 0;
  responseText = '';
  withCredentials = false;
  url = '';
  headers: Record<string, string> = {};
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open(_m: string, url: string) {
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send(form: FormData) {
    sent.push({ url: this.url, form, headers: this.headers });
    respond(this);
  }
}

const me = { id: 'elena', fullName: 'Elena Rostova', role: 'Client' as const };
const stored = (over: Partial<Message> = {}): Message => ({
  id: '00000000-0000-7000-8000-000000000099',
  conversationId: 'c1',
  sender: { id: 'elena', fullName: 'Elena Rostova' },
  senderRole: 'Client',
  kind: 'Attachment',
  body: '',
  clientMessageId: 'x1',
  createdAt: '2026-12-24T01:00:00.000Z',
  attachment: { id: 'a1', fileName: 'receipt.jpg', mimeType: 'image/jpeg', sizeBytes: 2048 },
  ...over,
});

let sock: FakeSocket;
let history: Message[];
const fetched: string[] = [];

beforeEach(() => {
  sock = new FakeSocket();
  setSocketFactory(() => sock as unknown as ChatSocket);
  sent = [];
  history = [];
  fetched.length = 0;
  respond = (x) => {
    x.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
    x.status = 201;
    x.responseText = JSON.stringify(stored());
    x.onload?.();
  };
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      fetched.push(url);
      if (url.includes('/messages')) return new Response(JSON.stringify({ items: history, hasMore: false }), { status: 200 });
      if (url.includes('/content')) return new Response(new Blob(['bytes']), { status: 200 });
      return new Response(null, { status: 204 });
    }),
  );
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const choose = (file: File) => fireEvent.change(screen.getByTestId('attach-input'), { target: { files: [file] } });
const file = (name: string, type: string, size = 2048) => new File([new Uint8Array(size)], name, { type });

describe('checkFile', () => {
  it('allows JPEG, PNG and PDF up to 5 MB whose extension matches the type', () => {
    expect(checkFile({ name: 'a.jpg', type: 'image/jpeg', size: 10 })).toBeNull();
    expect(checkFile({ name: 'a.PNG', type: 'image/png', size: 10 })).toBeNull();
    expect(checkFile({ name: 'a.pdf', type: 'application/pdf', size: 5_242_880 })).toBeNull();
    expect(checkFile({ name: 'a.pdf', type: 'application/pdf', size: 5_242_881 })).toBe(SIZE_MESSAGE);
    expect(checkFile({ name: 'a.txt', type: 'text/plain', size: 10 })).toBe(TYPE_MESSAGE);
    expect(checkFile({ name: 'a.pdf', type: 'image/png', size: 10 })).toBe(TYPE_MESSAGE);
  });
});

describe('attach in the chat', () => {
  it('a rejected type and an oversize file show the reason and send nothing', async () => {
    render(<ChatView conversationId="c1" me={me} attachments />);
    await screen.findByText(/No messages yet/);
    choose(file('notes.txt', 'text/plain'));
    expect(await screen.findByRole('alert')).toHaveTextContent(TYPE_MESSAGE);
    choose(file('big.pdf', 'application/pdf', 5_242_881));
    expect(await screen.findByRole('alert')).toHaveTextContent(SIZE_MESSAGE);
    expect(sent).toHaveLength(0);
  });

  it('shows the server reason when the server refuses the file', async () => {
    respond = (x) => {
      x.status = 400;
      x.responseText = JSON.stringify({ error: { code: 'VALIDATION', message: 'x', fields: { file: 'FILE_TYPE_NOT_ALLOWED' } } });
      x.onload?.();
    };
    render(<ChatView conversationId="c1" me={me} attachments />);
    await screen.findByText(/No messages yet/);
    choose(file('fake.png', 'image/png'));
    expect(await screen.findByRole('alert')).toHaveTextContent(TYPE_MESSAGE);
    expect(screen.queryByTestId('message')).toBeNull();
  });

  it('uploads with progress and the caption, then shows a chip once even when the socket echoes it', async () => {
    let finish: () => void = () => undefined;
    respond = (x) => {
      x.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 });
      finish = () => {
        x.status = 201;
        x.responseText = JSON.stringify(stored({ body: 'For my claim' }));
        x.onload?.();
      };
    };
    render(<ChatView conversationId="c1" me={me} attachments />);
    await screen.findByText(/No messages yet/);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'For my claim' } });
    choose(file('receipt.jpg', 'image/jpeg'));
    expect(await screen.findByRole('status')).toHaveTextContent('Uploading… 40%');
    expect(sent[0]!.url).toBe('http://localhost:4002/conversations/c1/attachments');
    expect(sent[0]!.form.get('body')).toBe('For my claim');
    expect(sent[0]!.form.get('clientMessageId')).toBeTruthy();
    act(() => finish());
    expect(await screen.findByRole('button', { name: /Preview receipt\.jpg, 2 KB/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('');
    act(() => sock.fire('message:new', stored({ body: 'For my claim' })));
    expect(screen.getAllByTestId('message')).toHaveLength(1);
  });

  it('an image opens a preview from an object URL, revoked on close', async () => {
    history = [stored()];
    render(<ChatView conversationId="c1" me={me} />);
    fireEvent.click(await screen.findByRole('button', { name: /Preview receipt\.jpg/ }));
    const dialog = await screen.findByRole('dialog', { name: 'receipt.jpg' });
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:fake');
    expect(fetched).toContain('http://localhost:4002/attachments/a1/content');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake'));
  });

  it('a PDF downloads instead of previewing', async () => {
    history = [stored({ attachment: { id: 'a2', fileName: 'report.pdf', mimeType: 'application/pdf', sizeBytes: 4096 } })];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<ChatView conversationId="c1" me={me} />);
    fireEvent.click(await screen.findByRole('button', { name: /Download report\.pdf/ }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
    click.mockRestore();
  });

  it('Attach is disabled while the client waits, and absent when the chat has no attachments', async () => {
    const { unmount } = render(<ChatView conversationId="c1" me={me} attachments disabledReason="You're waiting for an agent" />);
    await screen.findByText(/No messages yet/);
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    unmount();
    render(<ChatView conversationId="c1" me={me} />);
    await screen.findByText(/No messages yet/);
    expect(screen.queryByRole('button', { name: 'Attach' })).toBeNull();
  });
});
