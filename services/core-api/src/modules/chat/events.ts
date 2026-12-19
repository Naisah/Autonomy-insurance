import { EventEmitter } from 'node:events';
import type { MessageDto } from './service.js';

// In-process hook between the chat REST routes (T033), the socket server (T034) and other
// writers of chat messages (attachments T033b, AI handoff T043). Whoever stores a message emits
// `message`; the socket module forwards it to the room. Payloads never go to logs.
export interface ChatEvents {
  message: [{ conversationId: string; message: MessageDto; senderUserId: string | null }];
  read: [{ conversationId: string; userId: string; lastReadMessageId: string }];
}

class ChatEventBus extends EventEmitter<ChatEvents> {}

export const chatEvents = new ChatEventBus();
chatEvents.setMaxListeners(50);
