import 'dart:async';

import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import '../chat/chat_api.dart';
import '../chat/chat_models.dart';
import 'agent_api.dart';

/// mobile/agent-home (T090a, stories B2, F1, A4): counts, the Available/Away switch, and the
/// assigned clients with unread badges. Tapping a client opens the agent chat. No reward data.
class AgentHomeScreen extends StatefulWidget {
  const AgentHomeScreen({super.key, required this.api, required this.rest, required this.transport, required this.openChat, this.showStats = true, this.unreadOnly = false});
  final AgentApi api;
  final ChatRest rest;

  /// Live unread counts (conversation:unread). Optional.
  final ChatTransport? Function() transport;
  final FutureOr<void> Function(BuildContext context, ConversationRow row) openChat;

  /// The Chats tab reuses this list without the counts.
  final bool showStats;
  final bool unreadOnly;

  @override
  State<AgentHomeScreen> createState() => _AgentHomeScreenState();
}

class _AgentHomeScreenState extends State<AgentHomeScreen> {
  AgentStats? stats;
  List<ConversationRow>? rows;
  bool failed = false;
  bool saving = false;
  String query = '';
  ChatTransport? transport;
  StreamSubscription<Object?>? sub;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    transport = widget.transport();
    sub = transport?.unread.listen((u) {
      final list = rows;
      if (list == null) return;
      setState(() => rows = [for (final r in list) r.id == u.conversationId ? r.withUnread(u.unreadCount) : r]);
    });
    _load();
  }

  @override
  void dispose() {
    sub?.cancel();
    transport?.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => failed = false);
    try {
      final s = widget.showStats ? await widget.api.stats() : null;
      final r = await widget.rest.conversations(q: query, unreadOnly: widget.unreadOnly);
      if (mounted) {
        setState(() {
          stats = s;
          rows = r;
        });
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  Future<void> _toggle(bool v) async {
    final s = stats;
    if (s == null || saving) return;
    setState(() {
      saving = true;
      stats = s.withAvailable(v);
    });
    try {
      await widget.api.setAvailable(v);
    } catch (_) {
      if (mounted) {
        setState(() => stats = s);
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('Could not change your availability')));
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  void _search(String v) {
    query = v.trim();
    debounce?.cancel();
    debounce = Timer(const Duration(milliseconds: 300), _load);
  }

  @override
  Widget build(BuildContext context) {
    if (failed) {
      return StateView(title: 'Something went wrong', message: "We couldn't load your clients.", actionLabel: 'Try again', onAction: _load);
    }
    final list = rows;
    if (list == null) return const Center(child: CircularProgressIndicator());
    final s = stats;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.pageMargin),
        children: [
          if (s != null) ...[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Available for new clients', style: AppText.titleMd),
              subtitle: Text(s.available ? 'Available' : 'Away', style: AppText.bodySm),
              value: s.available,
              onChanged: saving ? null : _toggle,
            ),
            Wrap(spacing: AppSpacing.gutterSm, runSpacing: AppSpacing.gutterSm, children: [
              _Stat('Clients', '${s.clientCount} of ${s.maxClients}'),
              _Stat('Unread chats', '${s.unreadConversations}'),
              _Stat('Estimates to review', '${s.pendingEstimates}'),
              _Stat('Open claims', '${s.openClaims}'),
            ]),
            const SizedBox(height: AppSpacing.gutterLg),
          ],
          TextField(
            decoration: const InputDecoration(labelText: 'Search clients', prefixIcon: Icon(Icons.search)),
            onChanged: _search,
          ),
          const SizedBox(height: AppSpacing.gutterSm),
          if (list.isEmpty)
            Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterLg),
              child: Text(
                widget.unreadOnly ? 'No unread chats.' : (query.isEmpty ? 'No clients assigned yet.' : 'No clients match your search.'),
                textAlign: TextAlign.center,
                style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
              ),
            ),
          for (final r in list)
            ListTile(
              key: Key('client-${r.id}'),
              contentPadding: EdgeInsets.zero,
              title: Text(r.clientName, style: AppText.titleMd),
              subtitle: r.lastMessage == null
                  ? null
                  : Text(previewOf(r.lastMessage!), maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.bodySm),
              trailing: r.unreadCount > 0
                  ? Badge(label: Text('${r.unreadCount}'), backgroundColor: AppColors.primary, textColor: AppColors.onPrimary)
                  : null,
              onTap: () async {
                await widget.openChat(context, r);
                // Back from a chat: reload, so a client moved to another agent meanwhile leaves the
                // list and the counts are current (it stayed until the tab was changed).
                if (mounted) _load();
              },
            ),
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Container(
        key: Key('stat-$label'),
        width: 150,
        padding: const EdgeInsets.all(AppSpacing.gutterMd),
        decoration: BoxDecoration(color: AppColors.surfaceCard, borderRadius: BorderRadius.circular(AppRadius.md)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(value, style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
          Text(label, style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
        ]),
      );
}

/// The list's one-line preview. A file sent without a caption has an empty body, so the row
/// showed nothing under the client's name.
String previewOf(ChatMessage m) {
  if (m.body.trim().isNotEmpty) return m.body;
  final file = m.attachment;
  return file == null ? '' : 'File: ${file.fileName}';
}
