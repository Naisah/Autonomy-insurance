import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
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

  Future<void> _openFileClaim() async {
    final policyCtrl = TextEditingController();
    final amountCtrl = TextEditingController(text: '10000');
    final descCtrl = TextEditingController();
    var claimType = 'CriticalIllness';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: const Text('File a claim'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: policyCtrl, decoration: const InputDecoration(labelText: 'Policy ID')),
                DropdownButton<String>(
                  value: claimType,
                  isExpanded: true,
                  items: const [
                    DropdownMenuItem(value: 'CriticalIllness', child: Text('Critical illness')),
                    DropdownMenuItem(value: 'Disability', child: Text('Disability')),
                    DropdownMenuItem(value: 'Death', child: Text('Death')),
                  ],
                  onChanged: (v) => setS(() => claimType = v ?? 'CriticalIllness'),
                ),
                TextField(controller: amountCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Amount requested')),
                TextField(controller: descCtrl, decoration: const InputDecoration(labelText: 'Description')),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Submit')),
          ],
        ),
      ),
    );
    if (ok == true && policyCtrl.text.trim().isNotEmpty && descCtrl.text.trim().isNotEmpty) {
      await widget.api.fileAndSubmit(
        policyId: policyCtrl.text.trim(),
        claimType: claimType,
        eventDate: DateTime.now().toIso8601String().substring(0, 10),
        amountRequested: double.tryParse(amountCtrl.text.trim()) ?? 10000,
        description: descCtrl.text.trim(),
      );
      await _load();
    }
    policyCtrl.dispose();
    amountCtrl.dispose();
    descCtrl.dispose();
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
              title: Text('${c.claimNumber ?? 'Draft'} · ${c.claimType}'),
              subtitle: Text('Policy ${c.policyNumber} · ${c.status}'),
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
                  Text('${_selected!.claimNumber ?? 'Draft'} (${_selected!.status})', style: AppText.titleMd),
                  const SizedBox(height: AppSpacing.gutterXs),
                  Text(_selected!.description, style: AppText.bodyMd),
                  if (_selected!.payoutDueDate != null) ...[
                    const SizedBox(height: AppSpacing.gutterXs),
                    Text(
                      'Payout due: ${_selected!.payoutDueDate}${_selected!.reasonLabel != null ? ' · ${_selected!.reasonLabel}' : ''}',
                      style: AppText.bodySm.copyWith(color: AppColors.primary),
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
