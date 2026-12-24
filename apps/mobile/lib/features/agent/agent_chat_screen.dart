import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../chat/chat_api.dart';
import '../chat/chat_controller.dart';
import '../chat/chat_models.dart';
import '../chat/chat_view.dart';
import '../chat-attachments/attachments.dart';
import 'escalation.dart';

/// mobile/agent-chat (T090a): the same live chat as the client (T085a), opened from a client row.
class AgentChatScreen extends StatefulWidget {
  const AgentChatScreen({super.key, required this.row, required this.me, required this.rest, required this.transport, this.attachments, this.escalation});
  final ConversationRow row;
  final ChatMe me;
  final ChatRest rest;
  final ChatTransport Function() transport;

  /// Files in the chat (B5). Defaults to the device picker and the core-api client behind [rest].
  final AttachmentKit? attachments;

  /// Escalate to manager (B4). Defaults to the core-api client behind [rest].
  final EscalationApi? escalation;

  @override
  State<AgentChatScreen> createState() => _AgentChatScreenState();
}

class _AgentChatScreenState extends State<AgentChatScreen> {
  late final ChatTransport transport = widget.transport();
  late final ChatController controller =
      ChatController(conversationId: widget.row.id, me: widget.me, rest: widget.rest, transport: transport);

  late final EscalationApi? escalation = widget.escalation ?? escalationApiFor(widget.rest);

  Future<void> _escalate(BuildContext context) async {
    final api = escalation;
    if (api == null) return;
    final messenger = ScaffoldMessenger.of(context);
    if (await showEscalateDialog(context, api: api, conversationId: widget.row.id)) {
      messenger.showSnackBar(const SnackBar(content: Text('Sent to your manager. They can now read this chat.')));
    }
  }

  @override
  void dispose() {
    controller.dispose();
    transport.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(widget.row.clientName, style: AppText.titleLg),
          backgroundColor: AppColors.surface,
          actions: [
            if (escalation != null)
              PopupMenuButton<String>(
                key: const Key('agent-chat-menu'),
                tooltip: 'More',
                onSelected: (_) => _escalate(context),
                itemBuilder: (_) => const [PopupMenuItem(value: 'escalate', child: Text('Escalate to manager'))],
              ),
          ],
        ),
        body: ChatView(controller: controller, attachments: widget.attachments ?? attachmentKitFor(widget.rest)),
      );
}
