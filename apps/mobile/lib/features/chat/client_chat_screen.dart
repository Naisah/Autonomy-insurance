import 'package:flutter/material.dart';

import '../../shared/session.dart';
import '../../shared/states.dart';
import '../chat-attachments/attachments.dart';
import 'chat_api.dart';
import 'chat_controller.dart';
import 'chat_view.dart';

const waitingText = "You're waiting for an agent";

/// mobile/client-chat, agent tab (T085a, stories B1, B3): the client's one conversation with
/// their agent. A waiting client sees the composer disabled.
class ClientChatScreen extends StatefulWidget {
  const ClientChatScreen({super.key, required this.user, required this.rest, required this.transport, this.attachments});
  final SessionUser user;
  final ChatRest rest;
  final ChatTransport Function() transport;

  /// Files in the chat (B5). Defaults to the device picker and the core-api client behind [rest].
  final AttachmentKit? attachments;

  @override
  State<ClientChatScreen> createState() => _ClientChatScreenState();
}

class _ClientChatScreenState extends State<ClientChatScreen> {
  ChatTransport? transport;
  ChatController? controller;
  late final AttachmentKit? kit = widget.attachments ?? attachmentKitFor(widget.rest);
  bool failed = false;

  @override
  void initState() {
    super.initState();
    _open();
  }

  Future<void> _open() async {
    if (widget.user.agentWaiting) return;
    setState(() => failed = false);
    try {
      final rows = await widget.rest.conversations();
      if (!mounted || rows.isEmpty) return;
      final t = transport ??= widget.transport();
      setState(() => controller = ChatController(
            conversationId: rows.first.id,
            me: (id: widget.user.id, fullName: widget.user.fullName, role: 'Client'),
            rest: widget.rest,
            transport: t,
          ));
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void dispose() {
    controller?.dispose();
    transport?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.user.agentWaiting) {
      return Column(children: [
        const Expanded(
          child: StateView(title: waitingText, message: "Once an agent is assigned, you can chat here. The AI assistant and estimates still work."),
        ),
        SafeArea(
          top: false,
          child: TextField(enabled: false, decoration: const InputDecoration(labelText: "Message", helperText: waitingText)),
        ),
      ]);
    }
    if (failed) {
      return StateView(title: 'Something went wrong', message: "We couldn't open your chat.", actionLabel: 'Try again', onAction: _open);
    }
    final c = controller;
    if (c == null) return const Center(child: CircularProgressIndicator());
    return ChatView(controller: c, disabledReason: widget.user.agentWaiting ? waitingText : null, attachments: kit);
  }
}
