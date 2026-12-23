/// A file sent in the chat (contract Attachment, story B5).
class ChatAttachment {
  const ChatAttachment({required this.id, required this.fileName, required this.mimeType, required this.sizeBytes});

  factory ChatAttachment.fromJson(Map<String, Object?> j) => ChatAttachment(
        id: j['id'] as String,
        fileName: j['fileName'] as String,
        mimeType: j['mimeType'] as String,
        sizeBytes: (j['sizeBytes'] as num).toInt(),
      );

  final String id;
  final String fileName;
  final String mimeType;
  final int sizeBytes;

  bool get isImage => mimeType != 'application/pdf';
}

/// A chat message as the mobile app shows it (contract Message, plus local send state).
class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.conversationId,
    required this.body,
    required this.createdAt,
    this.senderId,
    this.senderName,
    this.senderRole,
    this.clientMessageId,
    this.attachment,
    this.pending = false,
    this.failed,
  });

  factory ChatMessage.fromJson(Map<String, Object?> j) {
    final sender = j['sender'] as Map<String, Object?>?;
    final file = j['attachment'] as Map<String, Object?>?;
    return ChatMessage(
      id: j['id'] as String,
      conversationId: j['conversationId'] as String,
      body: (j['body'] as String?) ?? '',
      createdAt: j['createdAt'] as String,
      senderId: sender?['id'] as String?,
      senderName: sender?['fullName'] as String?,
      senderRole: j['senderRole'] as String?,
      clientMessageId: j['clientMessageId'] as String?,
      attachment: file == null ? null : ChatAttachment.fromJson(file),
    );
  }

  final String id;
  final String conversationId;
  final String body;

  /// ISO 8601, so string order is time order.
  final String createdAt;
  final String? senderId;
  final String? senderName;
  final String? senderRole;
  final String? clientMessageId;
  final ChatAttachment? attachment;

  /// Not yet stored by the server (queued or in flight).
  final bool pending;

  /// Why sending failed, shown under the message.
  final String? failed;

  ChatMessage copyWith({String? id, String? createdAt, bool? pending, String? failed, bool clearFailed = false}) => ChatMessage(
        id: id ?? this.id,
        conversationId: conversationId,
        body: body,
        createdAt: createdAt ?? this.createdAt,
        senderId: senderId,
        senderName: senderName,
        senderRole: senderRole,
        clientMessageId: clientMessageId,
        attachment: attachment,
        pending: pending ?? this.pending,
        failed: clearFailed ? null : (failed ?? this.failed),
      );
}

/// One row of GET /conversations (contract ConversationSummary, the parts mobile shows).
class ConversationRow {
  const ConversationRow({required this.id, required this.clientId, required this.clientName, this.agentName, this.unreadCount = 0, this.lastMessage});

  factory ConversationRow.fromJson(Map<String, Object?> j) {
    final client = j['client'] as Map<String, Object?>;
    final agent = j['agent'] as Map<String, Object?>?;
    final last = j['lastMessage'] as Map<String, Object?>?;
    return ConversationRow(
      id: j['id'] as String,
      clientId: client['id'] as String,
      clientName: client['fullName'] as String,
      agentName: agent?['fullName'] as String?,
      unreadCount: (j['unreadCount'] as int?) ?? 0,
      lastMessage: last == null ? null : ChatMessage.fromJson(last),
    );
  }

  final String id;
  final String clientId;
  final String clientName;
  final String? agentName;
  final int unreadCount;
  final ChatMessage? lastMessage;

  ConversationRow withUnread(int n) =>
      ConversationRow(id: id, clientId: clientId, clientName: clientName, agentName: agentName, unreadCount: n, lastMessage: lastMessage);
}

class HistoryPage {
  const HistoryPage(this.items, this.hasMore);
  final List<ChatMessage> items;
  final bool hasMore;
}

/// Newest last. Replaces a pending copy (same clientMessageId and sender) or a known id; never duplicates.
List<ChatMessage> mergeMessages(List<ChatMessage> list, Iterable<ChatMessage> incoming) {
  final out = [...list];
  for (final m in incoming) {
    final i = out.indexWhere((x) =>
        x.id == m.id || (m.clientMessageId != null && x.clientMessageId == m.clientMessageId && x.senderId == m.senderId));
    if (i >= 0) {
      out[i] = m;
    } else {
      out.add(m);
    }
  }
  out.sort((a, b) => a.pending == b.pending ? a.createdAt.compareTo(b.createdAt) : (a.pending ? 1 : -1));
  return out;
}
