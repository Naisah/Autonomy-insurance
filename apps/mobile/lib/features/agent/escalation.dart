import 'package:dart_shared/theme/theme.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import '../../shared/core_api.dart';
import '../chat/chat_api.dart';

/// Escalate a chat to the agent's manager (story B4, contract escalateConversation).
const escalationReasonMax = 300;

abstract interface class EscalationApi {
  /// Opens an escalation. Throws [EscalationRefused] with the reason in words.
  Future<void> escalate(String conversationId, String reason);
}

class EscalationRefused implements Exception {
  const EscalationRefused(this.message);
  final String message;
  @override
  String toString() => message;
}

class HttpEscalationApi implements EscalationApi {
  HttpEscalationApi(this.api);
  final CoreApi api;

  @override
  Future<void> escalate(String conversationId, String reason) async {
    try {
      await api.run((dio, auth) => dio.post<void>('/conversations/$conversationId/escalate', options: auth, data: {'reason': reason}));
    } on DioException catch (e) {
      final s = e.response?.statusCode;
      throw EscalationRefused(switch (s) {
        409 => 'This chat is already with your manager.',
        403 || 404 => 'You can no longer escalate this chat.',
        400 => 'Write a reason of up to 300 characters.',
        null => "We couldn't reach the server. Check your connection and try again.",
        _ => 'Could not escalate. Try again.',
      });
    }
  }
}

/// The real API behind a chat backed by core-api; null for test doubles of [ChatRest].
EscalationApi? escalationApiFor(ChatRest rest) => rest is HttpChatRest ? HttpEscalationApi(rest.api) : null;

/// Asks for the reason and sends it. Returns true when the escalation was opened.
Future<bool> showEscalateDialog(BuildContext context, {required EscalationApi api, required String conversationId}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (_) => _EscalateDialog(api: api, conversationId: conversationId),
  );
  return ok ?? false;
}

class _EscalateDialog extends StatefulWidget {
  const _EscalateDialog({required this.api, required this.conversationId});
  final EscalationApi api;
  final String conversationId;

  @override
  State<_EscalateDialog> createState() => _EscalateDialogState();
}

class _EscalateDialogState extends State<_EscalateDialog> {
  final reason = TextEditingController();
  bool sending = false;
  String? error;

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = reason.text.trim();
    if (text.isEmpty) {
      setState(() => error = 'Write why your manager needs to see this chat.');
      return;
    }
    setState(() {
      sending = true;
      error = null;
    });
    try {
      await widget.api.escalate(widget.conversationId, text);
      if (mounted) Navigator.pop(context, true);
    } on EscalationRefused catch (e) {
      if (mounted) setState(() => error = e.message);
    } catch (_) {
      if (mounted) setState(() => error = 'Could not escalate. Try again.');
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text('Escalate to manager', style: AppText.titleLg),
        content: TextField(
          key: const Key('escalate-reason'),
          controller: reason,
          maxLength: escalationReasonMax,
          minLines: 2,
          maxLines: 4,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(labelText: 'Why does your manager need to see this chat?', errorText: error, errorMaxLines: 3),
        ),
        actions: [
          TextButton(onPressed: sending ? null : () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(key: const Key('escalate-send'), onPressed: sending ? null : _send, child: const Text('Escalate')),
        ],
      );
}
