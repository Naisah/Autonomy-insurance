import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import 'ai_api.dart';

const aiMaxBody = 1000;
const aiWaitingHandoffText = "You're waiting for an agent. Your message will be delivered once one is assigned.";

/// Two-segment wrapper for the client Chat tab (T085b): Agent chat and AI assistant.
class ClientChatTabs extends StatelessWidget {
  const ClientChatTabs({super.key, required this.agentChat, required this.aiChat});
  final Widget agentChat;
  final Widget aiChat;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Column(
        children: [
          const TabBar(
            tabs: [
              Tab(text: 'Agent'),
              Tab(text: 'AI assistant'),
            ],
          ),
          Expanded(
            child: TabBarView(children: [agentChat, aiChat]),
          ),
        ],
      ),
    );
  }
}

/// mobile/ai-chat (T085b, stories E1 and E2): general-knowledge AI assistant and handoff to agent.
class AiChatScreen extends StatefulWidget {
  const AiChatScreen({super.key, required this.api, this.onOpenAgent});
  final AiApi api;
  final VoidCallback? onOpenAgent;

  @override
  State<AiChatScreen> createState() => _AiChatScreenState();
}

class _AiChatScreenState extends State<AiChatScreen> {
  final _text = TextEditingController();
  final _scroll = ScrollController();

  List<AiMessage> _messages = [];
  bool _loading = true;
  String? _loadError;
  String? _bannerError;
  bool _sending = false;
  bool _handoffSuggested = false;
  String? _handoffStatus;
  bool _handingOff = false;
  bool _clearing = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _text.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final rows = await widget.api.conversation();
      if (!mounted) return;
      setState(() {
        _messages = rows;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadError = e is AiException ? e.message : 'Something went wrong';
        _loading = false;
      });
    }
  }

  Future<void> _send() async {
    final body = _text.text.trim();
    if (body.isEmpty || body.length > aiMaxBody || _sending) return;
    setState(() {
      _sending = true;
      _bannerError = null;
    });
    try {
      final res = await widget.api.ask(body);
      if (!mounted) return;
      setState(() {
        _messages = [..._messages, res.userMessage, res.reply];
        _handoffSuggested = res.handoffSuggested;
        _text.clear();
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _bannerError = e is AiException ? e.message : 'Something went wrong');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _handoff() async {
    if (_handingOff) return;
    setState(() {
      _handingOff = true;
      _bannerError = null;
    });
    try {
      final status = await widget.api.handoff();
      if (!mounted) return;
      setState(() {
        _handoffStatus = status;
        _handoffSuggested = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _bannerError = e is AiException ? e.message : 'Something went wrong');
    } finally {
      if (mounted) setState(() => _handingOff = false);
    }
  }

  Future<void> _clear() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear my AI chat'),
        content: const Text('This deletes your AI conversation history.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Clear')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _clearing = true;
      _bannerError = null;
    });
    try {
      await widget.api.clear();
      if (!mounted) return;
      setState(() {
        _messages = [];
        _handoffSuggested = false;
        _handoffStatus = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _bannerError = e is AiException ? e.message : 'Something went wrong');
    } finally {
      if (mounted) setState(() => _clearing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        _header(),
        if (_handoffStatus != null) _handoffBanner(),
        if (_bannerError != null) _errorBanner(_bannerError!),
        Expanded(child: _body()),
        // A slow provider can take up to 10 seconds; say something is happening.
        if (_sending)
          Padding(
            key: const Key('ai-thinking'),
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterMd, vertical: AppSpacing.gutterXs),
            child: Text('The assistant is thinking…', style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
          ),
        SafeArea(top: false, child: _composer()),
      ],
    );
  }

  Widget _header() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterMd, vertical: AppSpacing.gutterSm),
      decoration: const BoxDecoration(
        color: AppColors.surfaceCard,
        border: Border(bottom: BorderSide(color: AppColors.outline)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text('AI assistant', style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
              ),
              TextButton(
                onPressed: (_clearing || _messages.isEmpty) ? null : _clear,
                child: const Text('Clear my AI chat'),
              ),
            ],
          ),
          Text(
            'General questions only. For your own policy, premium or claim, talk to your agent.',
            style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
          ),
          const SizedBox(height: AppSpacing.gutterXs),
          _handoffSuggested
              ? FilledButton(
                  key: const Key('ai-handoff'),
                  onPressed: _handingOff ? null : _handoff,
                  child: const Text('Talk to my agent'),
                )
              : OutlinedButton(
                  key: const Key('ai-handoff'),
                  onPressed: _handingOff ? null : _handoff,
                  child: const Text('Talk to my agent'),
                ),
        ],
      ),
    );
  }

  Widget _handoffBanner() {
    final assigned = _handoffStatus == 'Assigned';
    return Container(
      width: double.infinity,
      color: AppColors.secondaryContainer,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterMd, vertical: AppSpacing.gutterXs),
      child: Row(
        children: [
          Expanded(
            child: Text(
              assigned ? 'Sent to your agent' : aiWaitingHandoffText,
              style: AppText.bodySm.copyWith(color: AppColors.onSecondaryContainer),
            ),
          ),
          if (assigned && widget.onOpenAgent != null)
            TextButton(onPressed: widget.onOpenAgent, child: const Text('Open agent chat')),
        ],
      ),
    );
  }

  Widget _errorBanner(String msg) {
    return Container(
      width: double.infinity,
      color: AppColors.primaryContainer,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterMd, vertical: AppSpacing.gutterXs),
      child: Text(msg, style: AppText.bodySm.copyWith(color: AppColors.onPrimaryContainer)),
    );
  }

  Widget _body() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_loadError != null) {
      return StateView(title: 'Something went wrong', message: _loadError!, actionLabel: 'Try again', onAction: _load);
    }
    if (_messages.isEmpty) {
      return const StateView(
        title: 'AI assistant',
        message: 'Ask a general question about term life insurance, premiums or claims.',
      );
    }
    final list = _messages.reversed.toList();
    return ListView.builder(
      controller: _scroll,
      reverse: true,
      padding: const EdgeInsets.all(AppSpacing.gutterMd),
      itemCount: list.length,
      itemBuilder: (_, i) => _AiBubble(message: list[i]),
    );
  }

  Widget _composer() {
    return ListenableBuilder(
      listenable: _text,
      builder: (context, _) {
        final trimmed = _text.text.trim();
        final tooLong = _text.text.length > aiMaxBody;
        final canSend = !_sending && trimmed.isNotEmpty && !tooLong;
        return Container(
          padding: const EdgeInsets.fromLTRB(AppSpacing.gutterMd, AppSpacing.gutterXs, AppSpacing.gutterSm, AppSpacing.gutterSm),
          decoration: const BoxDecoration(
            color: AppColors.surfaceCard,
            border: Border(top: BorderSide(color: AppColors.outline)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: TextField(
                  key: const Key('ai-input'),
                  controller: _text,
                  maxLines: 4,
                  minLines: 1,
                  decoration: InputDecoration(
                    hintText: 'Ask a general question…',
                    border: InputBorder.none,
                    counterText: _text.text.length > aiMaxBody - 200 ? '${_text.text.length} / $aiMaxBody' : null,
                  ),
                ),
              ),
              IconButton(
                key: const Key('ai-send'),
                onPressed: canSend ? _send : null,
                icon: const Icon(Icons.send),
                tooltip: 'Send',
              ),
            ],
          ),
        );
      },
    );
  }
}

class _AiBubble extends StatelessWidget {
  const _AiBubble({required this.message});
  final AiMessage message;

  @override
  Widget build(BuildContext context) {
    final mine = message.isUser;
    final bg = mine
        ? AppColors.primary
        : message.refused
            ? AppColors.surface
            : AppColors.surfaceCard;
    final fg = mine
        ? AppColors.onPrimary
        : message.refused
            ? AppColors.onSurfaceMuted
            : AppColors.onSurfaceStrong;

    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: AppSpacing.gutterXs),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterMd, vertical: AppSpacing.gutterSm),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.base),
          border: mine ? null : Border.all(color: AppColors.outline),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!mine) Text('AI assistant', style: AppText.labelSm.copyWith(color: fg.withValues(alpha: 0.75))),
            Text(message.body, style: AppText.bodyMd.copyWith(color: fg)),
          ],
        ),
      ),
    );
  }
}
