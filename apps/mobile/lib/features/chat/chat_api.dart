import 'dart:async';

import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../app/app_config.dart';
import '../../shared/core_api.dart';
import '../../shared/session.dart';
import 'chat_models.dart';

const chatPage = 30;
const bodyMax = 2000;

/// REST calls for chat (contract tag Chat).
abstract interface class ChatRest {
  Future<List<ConversationRow>> conversations({String? q, bool unreadOnly = false});
  Future<HistoryPage> history(String conversationId, {String? before});
  Future<void> markRead(String conversationId, String lastReadMessageId);
}

class HttpChatRest implements ChatRest {
  HttpChatRest(this.api);
  final CoreApi api;

  @override
  Future<List<ConversationRow>> conversations({String? q, bool unreadOnly = false}) => api.run((dio, auth) async {
        final res = await dio.get<Map<String, Object?>>('/conversations', options: auth, queryParameters: {
          if (q != null && q.isNotEmpty) 'q': q,
          if (unreadOnly) 'unreadOnly': 'true',
        });
        return [for (final i in res.data!['items'] as List<Object?>) ConversationRow.fromJson(i as Map<String, Object?>)];
      });

  @override
  Future<HistoryPage> history(String conversationId, {String? before}) => api.run((dio, auth) async {
        final res = await dio.get<Map<String, Object?>>('/conversations/$conversationId/messages',
            options: auth, queryParameters: {'limit': chatPage, if (before != null) 'before': before});
        final items = [for (final i in res.data!['items'] as List<Object?>) ChatMessage.fromJson(i as Map<String, Object?>)];
        return HistoryPage(items, res.data!['hasMore'] == true);
      });

  @override
  Future<void> markRead(String conversationId, String lastReadMessageId) => api.run((dio, auth) async {
        await dio.post<void>('/conversations/$conversationId/read', options: auth, data: {'lastReadMessageId': lastReadMessageId});
      });
}

/// The live connection (Socket.IO, contract real-time chat). Tests use a fake.
abstract interface class ChatTransport {
  bool get connected;
  Stream<bool> get connection;
  Stream<ChatMessage> get messages;
  Stream<String> get revoked;
  Stream<({String conversationId, int unreadCount})> get unread;

  /// Emits [event] and waits for the ack. Throws [TimeoutException] when none comes.
  Future<Map<String, Object?>> request(String event, Map<String, Object?> data);
  void dispose();
}

class SocketChatTransport implements ChatTransport {
  SocketChatTransport(this.session, {String? baseUrl, this.ackTimeout = const Duration(seconds: 5)}) {
    _socket = io.io(
      baseUrl ?? AppConfig.coreApiBaseUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          // Each screen gets its own connection. The library shares one per address by default,
          // so closing a chat closed the list's connection too, and its unread badges stopped
          // updating until the app restarted (seen on the emulator).
          .enableForceNew()
          .disableAutoConnect()
          .enableReconnection()
          .setAuthFn((cb) => cb({'token': session.accessToken ?? ''}))
          .build(),
    );
    _socket.onConnect((_) => _connection.add(true));
    _socket.onDisconnect((_) => _connection.add(false));
    _socket.onConnectError((e) => _onConnectError(e));
    _socket.on('message:new', (m) => _messages.add(ChatMessage.fromJson(Map<String, Object?>.from(m as Map))));
    _socket.on('access_revoked', (e) => _revoked.add((e as Map)['conversationId'] as String));
    _socket.on('conversation:unread', (e) {
      final m = e as Map;
      _unread.add((conversationId: m['conversationId'] as String, unreadCount: m['unreadCount'] as int));
    });
    _socket.connect();
  }

  final SessionController session;
  final Duration ackTimeout;
  late final io.Socket _socket;
  final _connection = StreamController<bool>.broadcast();
  final _messages = StreamController<ChatMessage>.broadcast();
  final _revoked = StreamController<String>.broadcast();
  final _unread = StreamController<({String conversationId, int unreadCount})>.broadcast();
  bool _refreshing = false;

  /// A refused handshake (expired token): refresh once through the session, then reconnect.
  Future<void> _onConnectError(Object? e) async {
    _connection.add(false);
    final text = e is Map ? '${e['message']}' : '$e';
    if (!text.contains('UNAUTHORIZED') || _refreshing) return;
    _refreshing = true;
    final stale = session.accessToken;
    try {
      await session.authorized((token) async {
        if (token == stale) throw const UnauthorizedException();
      });
      _socket.connect();
    } catch (_) {
      // The session moved to expired; the shell shows sign-in.
    } finally {
      _refreshing = false;
    }
  }

  @override
  bool get connected => _socket.connected;
  @override
  Stream<bool> get connection => _connection.stream;
  @override
  Stream<ChatMessage> get messages => _messages.stream;
  @override
  Stream<String> get revoked => _revoked.stream;
  @override
  Stream<({String conversationId, int unreadCount})> get unread => _unread.stream;

  @override
  Future<Map<String, Object?>> request(String event, Map<String, Object?> data) {
    // Never emit while down: the library would buffer it and send it again on reconnect,
    // next to our own queue's resend.
    if (!_socket.connected) return Future.error(TimeoutException('offline'));
    final done = Completer<Map<String, Object?>>();
    _socket.emitWithAck(event, data, ack: (res) {
      if (!done.isCompleted) done.complete(Map<String, Object?>.from(res as Map));
    });
    return done.future.timeout(ackTimeout);
  }

  @override
  void dispose() {
    _socket.dispose();
    _connection.close();
    _messages.close();
    _revoked.close();
    _unread.close();
  }
}
