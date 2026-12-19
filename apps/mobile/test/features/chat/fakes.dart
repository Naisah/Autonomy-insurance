import 'dart:async';

import 'package:mobile/features/chat/chat_api.dart';
import 'package:mobile/features/chat/chat_models.dart';

ChatMessage msg(String id, String body, {String sender = 'agent-1', String name = 'Maya Santos', String conv = 'conv-1', String? cmid, int minute = 0}) =>
    ChatMessage(
      id: id,
      conversationId: conv,
      body: body,
      createdAt: DateTime.utc(2026, 12, 19, 10, minute).toIso8601String(),
      senderId: sender,
      senderName: name,
      clientMessageId: cmid,
    );

class FakeRest implements ChatRest {
  FakeRest({this.pages = const [], this.rows = const []});
  final List<HistoryPage> pages;
  final List<ConversationRow> rows;
  final historyCalls = <String?>[];
  final reads = <String>[];
  int conversationCalls = 0;
  ({String? q, bool unreadOnly})? lastQuery;

  @override
  Future<List<ConversationRow>> conversations({String? q, bool unreadOnly = false}) async {
    conversationCalls++;
    lastQuery = (q: q, unreadOnly: unreadOnly);
    return rows;
  }

  @override
  Future<HistoryPage> history(String conversationId, {String? before}) async {
    historyCalls.add(before);
    final i = historyCalls.length - 1;
    return i < pages.length ? pages[i] : const HistoryPage([], false);
  }

  @override
  Future<void> markRead(String conversationId, String lastReadMessageId) async => reads.add(lastReadMessageId);
}

/// A socket stand-in: tests flip [online] and answer each request with [answer].
class FakeTransport implements ChatTransport {
  FakeTransport({bool online = false}) : _online = online;
  bool _online;
  final requests = <(String, Map<String, Object?>)>[];

  /// Returns the ack for a request; null means no ack (times out).
  Map<String, Object?>? Function(String event, Map<String, Object?> data) answer = (event, data) => event == 'message:send'
      ? {'ok': true, 'id': 'srv-${data['clientMessageId']}', 'createdAt': DateTime.utc(2026, 12, 19, 11).toIso8601String(), 'clientMessageId': data['clientMessageId']}
      : {'ok': true};

  final _connection = StreamController<bool>.broadcast();
  final _messages = StreamController<ChatMessage>.broadcast();
  final _revoked = StreamController<String>.broadcast();
  final _unread = StreamController<({String conversationId, int unreadCount})>.broadcast();
  bool disposed = false;

  void goOnline() {
    _online = true;
    _connection.add(true);
  }

  void goOffline() {
    _online = false;
    _connection.add(false);
  }

  void push(ChatMessage m) => _messages.add(m);
  void revoke(String id) => _revoked.add(id);
  void pushUnread(String id, int n) => _unread.add((conversationId: id, unreadCount: n));

  List<Map<String, Object?>> sent() => [for (final r in requests) if (r.$1 == 'message:send') r.$2];

  @override
  bool get connected => _online;
  @override
  Stream<bool> get connection => _connection.stream;
  @override
  Stream<ChatMessage> get messages => _messages.stream;
  @override
  Stream<String> get revoked => _revoked.stream;
  @override
  Stream<({String conversationId, int unreadCount})> get unread => _unread.stream;

  @override
  Future<Map<String, Object?>> request(String event, Map<String, Object?> data) async {
    if (!_online) throw TimeoutException('offline');
    requests.add((event, data));
    final res = answer(event, data);
    if (res == null) throw TimeoutException('no ack');
    return res;
  }

  @override
  void dispose() => disposed = true;
}
