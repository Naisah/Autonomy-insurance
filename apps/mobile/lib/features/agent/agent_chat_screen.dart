import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../chat/chat_api.dart';
import '../chat/chat_controller.dart';
import '../chat/chat_models.dart';
import '../chat/chat_view.dart';

/// mobile/agent-chat (T090a): the same live chat as the client (T085a), opened from a client row.
class AgentChatScreen extends StatefulWidget {
  const AgentChatScreen({super.key, required this.row, required this.me, required this.rest, required this.transport});
  final ConversationRow row;
  final ChatMe me;
  final ChatRest rest;
  final ChatTransport Function() transport;

  @override
  State<AgentChatScreen> createState() => _AgentChatScreenState();
}

class _AgentChatScreenState extends State<AgentChatScreen> {
  late final ChatTransport transport = widget.transport();
  late final ChatController controller =
      ChatController(conversationId: widget.row.id, me: widget.me, rest: widget.rest, transport: transport);

  @override
  void dispose() {
    controller.dispose();
    transport.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.row.clientName, style: AppText.titleLg), backgroundColor: AppColors.surface),
        body: ChatView(controller: controller),
      );
}
