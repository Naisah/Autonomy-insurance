import 'package:dio/dio.dart';

import '../../shared/core_api.dart';

/// mobile/ai-chat data (T085b, stories E1 and E2): contract AiMessage, AiReply, and AI routes.

class AiMessage {
  const AiMessage({
    required this.id,
    required this.role,
    required this.body,
    required this.refused,
    required this.createdAt,
  });

  factory AiMessage.fromJson(Map<String, Object?> j) => AiMessage(
        id: j['id'] as String,
        role: j['role'] as String,
        body: j['body'] as String,
        refused: (j['refused'] as bool?) ?? false,
        createdAt: j['createdAt'] as String,
      );

  final String id;
  final String role;
  final String body;
  final bool refused;
  final String createdAt;

  bool get isUser => role == 'User';
}

class AiReply {
  const AiReply({
    required this.userMessage,
    required this.reply,
    required this.handoffSuggested,
    this.source,
  });

  factory AiReply.fromJson(Map<String, Object?> j) => AiReply(
        userMessage: AiMessage.fromJson(j['userMessage'] as Map<String, Object?>),
        reply: AiMessage.fromJson(j['reply'] as Map<String, Object?>),
        handoffSuggested: (j['handoffSuggested'] as bool?) ?? false,
        source: j['source'] as String?,
      );

  final AiMessage userMessage;
  final AiMessage reply;
  final bool handoffSuggested;
  final String? source;
}

class AiException implements Exception {
  const AiException(this.message);
  final String message;
}

class AiRateLimitException extends AiException {
  const AiRateLimitException() : super('You can send 20 messages an hour to the assistant. Try again later.');
}

class AiUnavailableException extends AiException {
  const AiUnavailableException() : super('The AI assistant is temporarily unavailable. You can still talk to your agent.');
}

abstract interface class AiApi {
  Future<List<AiMessage>> conversation();
  Future<AiReply> ask(String body);
  Future<void> clear();
  Future<String> handoff();
}

class HttpAiApi implements AiApi {
  HttpAiApi(this.core);
  final CoreApi core;

  Never _throwFromDio(DioException e) {
    final status = e.response?.statusCode;
    final err = (e.response?.data is Map) ? (e.response!.data as Map)['error'] : null;
    final code = err is Map ? err['code'] as String? : null;
    if (status == 429 || code == 'RATE_LIMITED') throw const AiRateLimitException();
    if (status == 503 || code == 'AI_UNAVAILABLE') throw const AiUnavailableException();
    final msg = err is Map ? err['message'] as String? : null;
    throw AiException(msg ?? 'Something went wrong');
  }

  @override
  Future<List<AiMessage>> conversation() => core.run((dio, o) async {
        try {
          final res = await dio.get<Map<String, Object?>>('/ai/conversation', options: o);
          return [for (final j in res.data!['messages'] as List) AiMessage.fromJson(j as Map<String, Object?>)];
        } on DioException catch (e) {
          _throwFromDio(e);
        }
      });

  @override
  Future<AiReply> ask(String body) => core.run((dio, o) async {
        try {
          final res = await dio.post<Map<String, Object?>>('/ai/conversation/messages', data: {'body': body}, options: o);
          return AiReply.fromJson(res.data!);
        } on DioException catch (e) {
          _throwFromDio(e);
        }
      });

  @override
  Future<void> clear() => core.run((dio, o) async {
        try {
          await dio.delete<void>('/ai/conversation/messages', options: o);
        } on DioException catch (e) {
          _throwFromDio(e);
        }
      });

  @override
  Future<String> handoff() => core.run((dio, o) async {
        try {
          final res = await dio.post<Map<String, Object?>>('/ai/conversation/handoff', options: o);
          return res.data!['agentStatus'] as String;
        } on DioException catch (e) {
          _throwFromDio(e);
        }
      });
}
