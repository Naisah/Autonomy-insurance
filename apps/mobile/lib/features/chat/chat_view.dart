import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import '../chat-attachments/attachment_widgets.dart';
import '../chat-attachments/attachments.dart';
import 'chat_api.dart';
import 'chat_controller.dart';
import 'chat_models.dart';

/// The chat screen body shared by client and agent (T085a, T090a): messages newest at the
/// bottom, older on scroll up, a reconnecting banner, and a keyboard-safe composer.
class ChatView extends StatefulWidget {
  const ChatView({super.key, required this.controller, this.disabledReason, this.attachments});
  final ChatController controller;

  /// Sends and opens files (story B5); null hides Attach.
  final AttachmentKit? attachments;

  /// When set, the composer is disabled and this text explains why.
  final String? disabledReason;

  @override
  State<ChatView> createState() => _ChatViewState();
}

class _ChatViewState extends State<ChatView> {
  final text = TextEditingController();
  final scroll = ScrollController();
  bool loadingOlder = false;
  Attacher? attacher;

  @override
  void initState() {
    super.initState();
    final kit = widget.attachments;
    if (kit != null) attacher = Attacher(kit: kit, chat: widget.controller);
    scroll.addListener(() {
      // The list is reversed, so the top (oldest) is the max extent.
      if (scroll.position.pixels >= scroll.position.maxScrollExtent - 40) _older();
    });
  }

  Future<void> _older() async {
    final c = widget.controller;
    if (loadingOlder || !c.hasMore) return;
    setState(() => loadingOlder = true);
    try {
      await c.loadOlder();
    } finally {
      if (mounted) setState(() => loadingOlder = false);
    }
  }

  @override
  void dispose() {
    text.dispose();
    scroll.dispose();
    attacher?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([widget.controller, text]),
      builder: (context, _) {
        final c = widget.controller;
        if (c.revoked) {
          return const StateView(title: 'This chat is no longer available', message: 'You no longer have access to this conversation.');
        }
        final disabled = widget.disabledReason;
        return Column(
          children: [
            if (c.connection == ChatConnection.reconnecting)
              Container(
                width: double.infinity,
                color: AppColors.warning,
                padding: const EdgeInsets.all(AppSpacing.gutterXs),
                child: Text('Reconnecting… messages you send will go out when you are back online.',
                    textAlign: TextAlign.center, style: AppText.bodySm.copyWith(color: AppColors.onWarning)),
              ),
            Expanded(child: _messages(c)),
            SafeArea(top: false, child: disabled != null ? _disabled(disabled) : _composer(c)),
          ],
        );
      },
    );
  }

  Widget _messages(ChatController c) {
    if (c.loading && c.items.isEmpty) return const Center(child: CircularProgressIndicator());
    if (c.error != null && c.items.isEmpty) {
      return StateView(title: 'Something went wrong', message: c.error!, actionLabel: 'Try again', onAction: c.retry);
    }
    // "Say hello" only when they can: a waiting client's composer is off and says why.
    if (c.items.isEmpty) {
      return widget.disabledReason != null
          ? const StateView(title: 'No messages yet', message: 'Your messages will show here.')
          : const StateView(title: 'No messages yet', message: 'Say hello to start the conversation.');
    }
    final list = c.items.reversed.toList();
    return Semantics(
      label: 'Messages',
      child: ListView.builder(
        controller: scroll,
        reverse: true,
        padding: const EdgeInsets.all(AppSpacing.gutterMd),
        itemCount: list.length + (c.hasMore ? 1 : 0),
        itemBuilder: (context, i) {
          if (i == list.length) {
            return Center(child: TextButton(onPressed: _older, child: const Text('Load older messages')));
          }
          return _Bubble(m: list[i], mine: list[i].senderId == c.me.id, kit: widget.attachments);
        },
      ),
    );
  }

  Widget _disabled(String reason) => Container(
        width: double.infinity,
        color: AppColors.secondaryContainer,
        padding: const EdgeInsets.all(AppSpacing.gutterMd),
        child: Text(reason, textAlign: TextAlign.center, style: AppText.bodyMd.copyWith(color: AppColors.onSecondaryContainer)),
      );

  Widget _composer(ChatController c) {
    final length = text.text.trim().length;
    final canSend = length > 0 && length <= bodyMax;
    final a = attacher;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      if (a != null) AttachStatus(attacher: a),
      Padding(
      padding: const EdgeInsets.all(AppSpacing.gutterSm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (a != null) AttachButton(attacher: a, caption: () => text.text, onSent: text.clear),
          Expanded(
            child: TextField(
              controller: text,
              minLines: 1,
              maxLines: 5,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                labelText: 'Message',
                counterText: text.text.length > 1800 ? '${text.text.length} / $bodyMax' : null,
                errorText: length > bodyMax ? 'Keep it under 2,000 characters' : null,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.gutterSm),
          FilledButton(
            onPressed: canSend
                ? () {
                    if (c.send(text.text)) text.clear();
                  }
                : null,
            child: const Text('Send'),
          ),
        ],
      ),
    ),
    ]);
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.m, required this.mine, this.kit});
  final ChatMessage m;
  final bool mine;
  final AttachmentKit? kit;

  @override
  Widget build(BuildContext context) {
    final status = m.failed ?? (m.pending ? 'Sending…' : null);
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 300),
        margin: const EdgeInsets.only(bottom: AppSpacing.gutterSm),
        padding: const EdgeInsets.all(AppSpacing.gutterSm),
        decoration: BoxDecoration(
          color: mine ? AppColors.primaryContainer : AppColors.surfaceCard,
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!mine && m.senderName != null) Text(m.senderName!, style: AppText.labelSm.copyWith(color: AppColors.onSurfaceMuted)),
            if (m.body.isNotEmpty) Text(m.body, style: AppText.bodyMd.copyWith(color: mine ? AppColors.onPrimaryContainer : AppColors.onSurface)),
            if (m.attachment != null) AttachmentChip(attachment: m.attachment!, mine: mine, kit: kit),
            if (status != null)
              Text(status, style: AppText.labelSm.copyWith(color: m.failed != null ? AppColors.error : AppColors.onSurfaceMuted)),
          ],
        ),
      ),
    );
  }
}
