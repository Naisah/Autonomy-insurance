import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';

import 'chat_api.dart';
import 'chat_models.dart';

enum ChatConnection { connecting, connected, reconnecting }

/// The signed-in user as chat needs it.
typedef ChatMe = ({String id, String fullName, String role});

String newClientMessageId() {
  final r = Random.secure();
  return List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}

/// Live chat state for one conversation (T085a, reused by the agent chat T090a). Same rules
/// as web T063: history 30 at a time, optimistic send keyed by clientMessageId, a queue while
/// offline that resends with the same id once back (the server stores it once).
class ChatController extends ChangeNotifier {
  ChatController({required this.conversationId, required this.me, required this.rest, required this.transport, this.newId = newClientMessageId}) {
    _subs = [
      transport.connection.listen((up) => up ? _onConnect() : _set(() => connection = ChatConnection.reconnecting)),
      transport.messages.listen((m) {
        if (m.conversationId == conversationId) _set(() => items = mergeMessages(items, [m]));
        _markRead();
      }),
      transport.revoked.listen((id) {
        if (id == conversationId) _set(() => revoked = true);
      }),
    ];
    _loadHistory();
    if (transport.connected) _onConnect();
  }

  final String conversationId;
  final ChatMe me;
  final ChatRest rest;
  final ChatTransport transport;
  final String Function() newId;

  List<ChatMessage> items = [];
  bool hasMore = false;
  bool loading = true;
  String? error;
  ChatConnection connection = ChatConnection.connecting;
  bool revoked = false;

  final List<({String clientMessageId, String body})> _queue = [];
  List<({String clientMessageId, String body})> get queued => List.unmodifiable(_queue);
  late final List<StreamSubscription<Object?>> _subs;
  bool _flushing = false;
  String? _lastRead;
  bool _disposed = false;

  /// Loads the history again after it failed. Without it a chat opened with no network stayed on
  /// "Something went wrong" after the network came back, until the screen was closed and reopened.
  Future<void> retry() async {
    if (loading) return;
    _set(() {
      error = null;
      loading = true;
    });
    await _loadHistory();
  }

  Future<void> _loadHistory() async {
    try {
      final page = await rest.history(conversationId);
      _set(() {
        items = mergeMessages(items, page.items);
        hasMore = page.hasMore;
      });
      _markRead();
    } catch (_) {
      _set(() => error = "We couldn't load your messages.");
    } finally {
      _set(() => loading = false);
    }
  }

  Future<void> _onConnect() async {
    _set(() => connection = ChatConnection.connected);
    if (error != null && items.isEmpty) unawaited(retry());
    try {
      final res = await transport.request('conversation:join', {'conversationId': conversationId});
      if (res['ok'] != true) _set(() => revoked = true);
    } catch (_) {
      // The next connect retries.
    }
    await flush();
  }

  /// Sends queued messages one at a time, in order. A missing ack keeps the message queued.
  Future<void> flush() async {
    if (_flushing) return;
    _flushing = true;
    try {
      while (_queue.isNotEmpty && transport.connected && !_disposed) {
        final next = _queue.first;
        Map<String, Object?> res;
        try {
          res = await transport.request('message:send', {'conversationId': conversationId, 'clientMessageId': next.clientMessageId, 'body': next.body});
        } catch (_) {
          break;
        }
        _queue.removeAt(0);
        final i = items.indexWhere((x) => x.clientMessageId == next.clientMessageId && x.senderId == me.id);
        if (i < 0) continue;
        if (res['ok'] == true && res['id'] is String) {
          final stored = items[i].copyWith(id: res['id'] as String, createdAt: res['createdAt'] as String?, pending: false, clearFailed: true);
          _set(() => items = mergeMessages(items, [stored]));
        } else {
          final reason = res['code'] == 'NO_AGENT_ASSIGNED' ? "You're waiting for an agent" : 'Not sent';
          _set(() => items = [...items]..[i] = items[i].copyWith(failed: reason));
        }
      }
    } finally {
      _flushing = false;
    }
  }

  /// Queues [text] and shows it at once. False when empty or longer than 2,000 characters.
  bool send(String text) {
    final body = text.trim();
    if (body.isEmpty || body.length > bodyMax) return false;
    final id = newId();
    _queue.add((clientMessageId: id, body: body));
    _set(() => items = [
          ...items,
          ChatMessage(
            id: 'local-$id',
            conversationId: conversationId,
            body: body,
            createdAt: DateTime.now().toUtc().toIso8601String(),
            senderId: me.id,
            senderName: me.fullName,
            senderRole: me.role,
            clientMessageId: id,
            pending: true,
          ),
        ]);
    unawaited(flush());
    return true;
  }

  /// Adds a message stored by another path (a file upload); the socket copy then merges into it.
  void add(ChatMessage m) => _set(() => items = mergeMessages(items, [m]));

  Future<void> loadOlder() async {
    final oldest = items.where((m) => !m.pending).firstOrNull;
    if (oldest == null || !hasMore) return;
    final page = await rest.history(conversationId, before: oldest.id);
    _set(() {
      items = mergeMessages(items, page.items);
      hasMore = page.hasMore;
    });
  }

  void _markRead() {
    final newest = items.reversed.where((m) => !m.pending && m.senderId != me.id).firstOrNull;
    if (newest == null || newest.id == _lastRead) return;
    _lastRead = newest.id;
    rest.markRead(conversationId, newest.id).catchError((_) => _lastRead = null);
  }

  void _set(VoidCallback f) {
    if (_disposed) return;
    f();
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }
}
