import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import '../../shared/words.dart';
import '../policy/policy_screen.dart' show day;
import 'claims_api.dart';

/// mobile/claims screen (T088, stories D1, D2).
class ClaimsScreen extends StatefulWidget {
  const ClaimsScreen({super.key, required this.api});
  final ClaimsApi api;

  @override
  State<ClaimsScreen> createState() => _ClaimsScreenState();
}

class _ClaimsScreenState extends State<ClaimsScreen> {
  List<ClaimSummary>? _items;
  ClaimSummary? _selected;
  bool _failed = false;
  final _reply = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _failed = false);
    try {
      final rows = await widget.api.list();
      if (mounted) setState(() => _items = rows);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _sendReply(String id) async {
    final text = _reply.text.trim();
    if (text.isEmpty) return;
    final updated = await widget.api.reply(id, text);
    if (!mounted) return;
    _reply.clear();
    setState(() => _selected = updated);
    await _load();
  }

  void _say(String text) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(text)));

  /// Pick one of the client's policies, a type, the event date, an amount above 0 and a description.
  Future<void> _openFileClaim() async {
    List<ClaimPolicy> policies;
    try {
      policies = await widget.api.policies();
    } catch (_) {
      _say('Could not load your policies. Please try again.');
      return;
    }
    if (!mounted) return;
    if (policies.isEmpty) {
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('No policy yet'),
          content: const Text(
            'You need a policy before you can file a claim. Send an estimate to your agent, and the policy appears here once it is approved.',
          ),
          actions: [FilledButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('OK'))],
        ),
      );
      return;
    }
    final form = await showDialog<_ClaimForm>(context: context, builder: (_) => _FileClaimDialog(policies: policies));
    if (form == null) return;
    try {
      final filed = await widget.api.fileAndSubmit(
        policyId: form.policyId,
        claimType: form.claimType,
        eventDate: form.eventDate,
        amountRequested: form.amount,
        description: form.description,
      );
      _say(filed.claimNumber == null ? 'Claim submitted.' : 'Claim ${filed.claimNumber} submitted.');
    } on ClaimRefused catch (e) {
      _say(e.message);
    } catch (_) {
      _say('Could not file the claim. Please try again.');
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_failed) {
      return StateView(title: 'Something went wrong', message: 'Could not load claims.', actionLabel: 'Try again', onAction: _load);
    }
    final items = _items;
    if (items == null) return const Center(child: CircularProgressIndicator());

    return ListView(
      padding: const EdgeInsets.all(AppSpacing.gutterMd),
      children: [
        FilledButton(key: const Key('file-claim-btn'), onPressed: _openFileClaim, child: const Text('File a claim')),
        const SizedBox(height: AppSpacing.gutterSm),
        if (items.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: AppSpacing.gutterLg),
            child: Text('No claims yet. Claims you file against your active policy appear here.', textAlign: TextAlign.center),
          ),
        for (final c in items)
          Card(
            child: ListTile(
              title: Text('${c.claimNumber ?? 'Draft'} · ${words(c.claimType)}'),
              subtitle: Text('Policy ${c.policyNumber} · ${words(c.status)}'),
              onTap: () => setState(() => _selected = c),
            ),
          ),
        if (_selected != null) ...[
          const SizedBox(height: AppSpacing.gutterMd),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterMd),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${_selected!.claimNumber ?? 'Draft'} (${words(_selected!.status)})', style: AppText.titleMd),
                  const SizedBox(height: AppSpacing.gutterXs),
                  Text(_selected!.description, style: AppText.bodyMd),
                  if (_selected!.payoutDueDate != null) ...[
                    const SizedBox(height: AppSpacing.gutterXs),
                    Text(
                      'Payout due: ${day(_selected!.payoutDueDate!)}${_selected!.reasonLabel != null ? ' · ${_selected!.reasonLabel}' : ''}',
                      style: AppText.bodySm.copyWith(color: AppColors.primary),
                    ),
                    // Spec 02 X7 and G5: payouts and reward effects are labeled as simulated.
                    Text('Simulated for this course demo. No money moves.', style: AppText.labelSm.copyWith(color: AppColors.onSurfaceMuted)),
                  ],
                  // Spec 02 D2 and D3: the timeline, with who, when and each note (what a Needs info asks for).
                  if (_selected!.timeline.isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.gutterSm),
                    for (final t in _selected!.timeline)
                      Padding(
                        padding: const EdgeInsets.only(top: AppSpacing.gutterXs),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${words(t.toStatus)}${t.actor != null ? ' by ${t.actor}' : ''}${t.createdAt.isNotEmpty ? ' · ${_when(t.createdAt)}' : ''}',
                              style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
                            ),
                            if (t.note != null) Text(t.note!, style: AppText.bodyMd),
                          ],
                        ),
                      ),
                  ],
                  if (_selected!.status == 'NeedsInfo') ...[
                    const SizedBox(height: AppSpacing.gutterSm),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            key: const Key('claim-reply-input'),
                            controller: _reply,
                            decoration: const InputDecoration(labelText: 'Reply', border: OutlineInputBorder()),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.gutterSm),
                        FilledButton(
                          key: const Key('claim-reply-send'),
                          onPressed: () => _sendReply(_selected!.id),
                          child: const Text('Send'),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// A timeline time on this phone's clock, like "Dec 24, 2026, 9:05 AM".
String _when(String iso) {
  final t = DateTime.parse(iso).toLocal();
  final d = day('${t.year}-${t.month}-${t.day}');
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$d, $h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}';
}

typedef _ClaimForm = ({String policyId, String claimType, String eventDate, double amount, String description});

String _isoDay(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The claim form. It owns its text controllers, so they live until the dialog has closed.
class _FileClaimDialog extends StatefulWidget {
  const _FileClaimDialog({required this.policies});
  final List<ClaimPolicy> policies;

  @override
  State<_FileClaimDialog> createState() => _FileClaimDialogState();
}

class _FileClaimDialogState extends State<_FileClaimDialog> {
  final _amount = TextEditingController(text: '10000');
  final _description = TextEditingController();
  late String _policyId = widget.policies.first.id;
  String _claimType = 'CriticalIllness';
  // Spec 02 D1: the client names the event date (not in the future). The server also refuses a
  // date before the policy started and says so.
  DateTime _eventDate = DateUtils.dateOnly(DateTime.now());
  String? _amountError;
  String? _descError;

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  void _submit() {
    final amount = double.tryParse(_amount.text.trim());
    final description = _description.text.trim();
    setState(() {
      _amountError = amount == null || amount <= 0 ? 'Enter an amount above ₱0' : null;
      _descError = description.isEmpty ? 'Describe what happened' : null;
    });
    if (_amountError != null || _descError != null) return;
    Navigator.of(context).pop<_ClaimForm>(
      (policyId: _policyId, claimType: _claimType, eventDate: _isoDay(_eventDate), amount: amount!, description: description),
    );
  }

  Future<void> _pickEventDate() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDatePicker(
      context: context,
      initialDate: _eventDate,
      firstDate: DateTime(2000),
      lastDate: today,
      helpText: 'When did it happen?',
    );
    if (picked != null) setState(() => _eventDate = picked);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('File a claim'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            DropdownButtonFormField<String>(
              key: const Key('claim-policy'),
              initialValue: _policyId,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Policy'),
              items: [for (final p in widget.policies) DropdownMenuItem(value: p.id, child: Text(p.policyNumber))],
              onChanged: (v) => setState(() => _policyId = v ?? _policyId),
            ),
            DropdownButtonFormField<String>(
              initialValue: _claimType,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Claim type'),
              items: const [
                DropdownMenuItem(value: 'CriticalIllness', child: Text('Critical illness')),
                DropdownMenuItem(value: 'Disability', child: Text('Disability')),
                DropdownMenuItem(value: 'Death', child: Text('Death')),
              ],
              onChanged: (v) => setState(() => _claimType = v ?? 'CriticalIllness'),
            ),
            const SizedBox(height: AppSpacing.gutterSm),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                key: const Key('claim-event-date'),
                onPressed: _pickEventDate,
                icon: const Icon(Icons.event),
                label: Text('Event date: ${day(_isoDay(_eventDate))}'),
              ),
            ),
            TextField(
              key: const Key('claim-amount'),
              controller: _amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(labelText: 'Amount requested (₱)', errorText: _amountError),
            ),
            TextField(
              key: const Key('claim-description'),
              controller: _description,
              maxLength: 2000,
              decoration: InputDecoration(labelText: 'Description', errorText: _descError),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
        FilledButton(key: const Key('claim-submit'), onPressed: _submit, child: const Text('Submit')),
      ],
    );
  }
}
