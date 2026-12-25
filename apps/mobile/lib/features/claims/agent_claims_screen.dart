import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/core_api.dart';
import '../../shared/states.dart';
import '../../shared/words.dart';
import '../dashboard/client_home_screen.dart' show peso;
import 'claims_api.dart' show ClaimRefused, claimRefusals;

/// mobile/agent-claims (story D3): agent reviews and decides client claims.
/// Never displays reward fields or payoutDueDate.

class AgentClaimRow {
  const AgentClaimRow({
    required this.id,
    required this.claimNumber,
    required this.clientName,
    required this.policyNumber,
    required this.claimType,
    required this.amountRequested,
    required this.description,
    required this.status,
  });

  factory AgentClaimRow.fromJson(Map<String, Object?> j) => AgentClaimRow(
        id: j['id'] as String,
        claimNumber: j['claimNumber'] as String,
        clientName: ((j['client'] as Map)['fullName'] as String?) ?? 'Client',
        policyNumber: j['policyNumber'] as String,
        claimType: j['claimType'] as String,
        amountRequested: j['amountRequested'] as String,
        description: j['description'] as String,
        status: j['status'] as String,
      );

  final String id;
  final String claimNumber;
  final String clientName;
  final String policyNumber;
  final String claimType;
  final String amountRequested;
  final String description;
  final String status;
}

abstract interface class AgentClaimsApi {
  Future<List<AgentClaimRow>> list();
  Future<AgentClaimRow> decide(String id, {required String action, double? amountApproved, String? note});
}

class HttpAgentClaimsApi implements AgentClaimsApi {
  HttpAgentClaimsApi(this.core);
  final CoreApi core;

  @override
  Future<List<AgentClaimRow>> list() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/agent/claims', options: o);
        return [for (final j in res.data!['items'] as List) AgentClaimRow.fromJson(j as Map<String, Object?>)];
      });

  @override
  Future<AgentClaimRow> decide(String id, {required String action, double? amountApproved, String? note}) =>
      core.run((dio, o) => claimRefusals(() async {
        final res = await dio.post<Map<String, Object?>>(
          '/agent/claims/$id/decision',
          data: {
            'action': action,
            if (amountApproved != null) 'amountApproved': amountApproved,
            if (note != null && note.isNotEmpty) 'note': note,
          },
          options: o,
        );
        return AgentClaimRow.fromJson(res.data!);
      }));
}

class AgentClaimsScreen extends StatefulWidget {
  const AgentClaimsScreen({super.key, required this.api});
  final AgentClaimsApi api;

  @override
  State<AgentClaimsScreen> createState() => _AgentClaimsScreenState();
}

class _AgentClaimsScreenState extends State<AgentClaimsScreen> {
  List<AgentClaimRow>? _items;
  AgentClaimRow? _selected;
  bool _failed = false;
  final _note = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  /// [quiet]: a refresh after an action. When it fails (no network), the list on screen stays and
  /// the action's own message shows; it used to swap the whole screen for "Could not load claims".
  final _detailKey = GlobalKey();

  /// Opens a claim below the list and scrolls to it: with a longer list the details opened out of
  /// sight, so a tap seemed to do nothing.
  void _open(AgentClaimRow c) {
    setState(() => _selected = c);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = _detailKey.currentContext;
      if (target != null && target.mounted) Scrollable.ensureVisible(target, duration: const Duration(milliseconds: 250));
    });
  }

  Future<void> _load({bool quiet = false}) async {
    if (!quiet) setState(() => _failed = false);
    try {
      final rows = await widget.api.list();
      if (!mounted) return;
      setState(() {
        _items = rows;
        // Keep the open claim in step with the list, so a refused decision shows where it is now.
        final open = _selected;
        if (open != null) _selected = rows.where((r) => r.id == open.id).firstOrNull ?? open;
      });
    } catch (_) {
      if (mounted && !(quiet && _items != null)) setState(() => _failed = true);
    }
  }

  // Decisions were not guarded: a double tap on Approve sent two (the second was refused), and a
  // refusal such as "This claim changed while you were working on it" was an uncaught error.
  bool _deciding = false;

  Future<void> _decide(AgentClaimRow c, String action) async {
    if (_deciding) return;
    final note = _note.text.trim();
    final messenger = ScaffoldMessenger.of(context);
    if ((action == 'RequestInfo' || action == 'Reject') && note.isEmpty) {
      messenger.showSnackBar(const SnackBar(content: Text('A note is required.')));
      return;
    }
    setState(() => _deciding = true);
    try {
      final updated = await widget.api.decide(
        c.id,
        action: action,
        amountApproved: action == 'Approve' ? double.tryParse(c.amountRequested) : null,
        note: note.isEmpty ? null : note,
      );
      if (!mounted) return;
      _note.clear();
      setState(() => _selected = updated);
    } on ClaimRefused catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    } catch (_) {
      messenger.showSnackBar(const SnackBar(content: Text('Could not save the decision. Please try again.')));
    } finally {
      if (mounted) setState(() => _deciding = false);
    }
    await _load(quiet: true);
  }

  @override
  Widget build(BuildContext context) {
    if (_failed) {
      return StateView(title: 'Something went wrong', message: 'Could not load claims.', actionLabel: 'Try again', onAction: _load);
    }
    final items = _items;
    if (items == null) return const Center(child: CircularProgressIndicator());
    if (items.isEmpty) return const StateView(title: 'No claims', message: 'Submitted client claims will appear here.');

    return ListView(
      padding: const EdgeInsets.all(AppSpacing.gutterMd),
      children: [
        for (final c in items)
          Card(
            child: ListTile(
              title: Text('${c.claimNumber} · ${c.clientName}'),
              subtitle: Text('${words(c.claimType)} · ${peso(c.amountRequested)} · ${words(c.status)}'),
              onTap: () => _open(c),
            ),
          ),
        if (_selected != null) ...[
          const SizedBox(height: AppSpacing.gutterMd),
          Card(
            key: _detailKey,
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterMd),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${_selected!.claimNumber} (${words(_selected!.status)})', style: AppText.titleMd),
                  const SizedBox(height: AppSpacing.gutterXs),
                  // Approve pays the amount requested, so the agent sees it here before deciding.
                  Text('Amount requested: ${peso(_selected!.amountRequested)}', style: AppText.bodyMd),
                  Text(_selected!.description, style: AppText.bodyMd),
                  const SizedBox(height: AppSpacing.gutterSm),
                  TextField(
                    key: const Key('agent-claim-note'),
                    controller: _note,
                    decoration: const InputDecoration(labelText: 'Note (required for Request info / Reject)', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: AppSpacing.gutterSm),
                  Wrap(
                    spacing: AppSpacing.gutterSm,
                    children: [
                      if (_selected!.status == 'Submitted')
                        OutlinedButton(onPressed: () => _decide(_selected!, 'StartReview'), child: const Text('Start review')),
                      if (_selected!.status == 'Submitted' || _selected!.status == 'UnderReview') ...[
                        FilledButton(onPressed: () => _decide(_selected!, 'Approve'), child: const Text('Approve')),
                        OutlinedButton(onPressed: () => _decide(_selected!, 'RequestInfo'), child: const Text('Request info')),
                        OutlinedButton(onPressed: () => _decide(_selected!, 'Reject'), child: const Text('Reject')),
                      ],
                      if (_selected!.status == 'Approved')
                        FilledButton(onPressed: () => _decide(_selected!, 'MarkPaid'), child: const Text('Mark paid')),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}
