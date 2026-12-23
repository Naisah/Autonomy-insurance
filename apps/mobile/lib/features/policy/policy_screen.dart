import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import '../dashboard/client_home_screen.dart' show DashCard, peso;
import 'policy_api.dart';
import '../../shared/words.dart';

/// mobile/client-policy (T087, stories C5, G5, same rules as web T066): details, the schedule
/// with Upcoming, Paid and Overdue chips and effective due dates, the extension card only when
/// the server sends a reason, and the demo "Mark as paid".
class PolicyScreen extends StatefulWidget {
  const PolicyScreen({super.key, required this.api, this.onChat});
  final PolicyApi api;

  /// "Chat with agent" (spec 06 mobile/client-policy); hidden when null.
  final VoidCallback? onChat;

  @override
  State<PolicyScreen> createState() => _PolicyScreenState();
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "2026-12-15" as "Dec 15, 2026".
String day(String iso) {
  final p = iso.split('-').map(int.parse).toList();
  return '${_months[p[1] - 1]} ${p[2]}, ${p[0]}';
}

/// The extension text when the server sent a reason, else null.
String? extensionText(PolicyItem p) {
  if (p.rewardNote != null) return p.rewardNote;
  final n = p.nextPayment;
  if (n?.reasonLabel != null) return 'Due date extended to ${day(n!.effectiveDueDate)}. ${n.reasonLabel}.';
  return null;
}

class _PolicyScreenState extends State<PolicyScreen> {
  List<PolicyItem>? policies;
  String? selected;
  ({List<ScheduleItem> items, int total})? schedule;
  bool failed = false;
  String? paying;

  PolicyItem? get policy => policies?.where((p) => p.id == selected).firstOrNull;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => failed = false);
    try {
      final list = await widget.api.list();
      if (!mounted) return;
      setState(() {
        policies = list;
        selected ??= (list.where((p) => p.status == 'Active').firstOrNull ?? list.firstOrNull)?.id;
      });
      if (selected != null) {
        final s = await widget.api.schedule(selected!);
        if (mounted) setState(() => schedule = s);
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  Future<void> _pay(ScheduleItem i) async {
    final p = policy;
    if (p == null) return;
    setState(() => paying = i.id);
    final messenger = ScaffoldMessenger.maybeOf(context);
    try {
      await widget.api.pay(p.id, i.id);
      messenger?.showSnackBar(const SnackBar(content: Text('Marked as paid (demo)')));
      await _load();
    } catch (_) {
      messenger?.showSnackBar(const SnackBar(content: Text("Couldn't mark it as paid. Try again.")));
    } finally {
      if (mounted) setState(() => paying = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (failed)
      return StateView(title: 'Something went wrong', message: "We couldn't load your policy.", actionLabel: 'Try again', onAction: _load);
    final list = policies;
    if (list == null) return const Center(child: CircularProgressIndicator());
    if (list.isEmpty) {
      return const StateView(title: 'No policy yet', message: 'Once your agent approves an estimate, your policy shows here.');
    }
    final p = policy!;
    final ext = extensionText(p);
    final s = schedule;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.pageMargin),
        children: [
          if (list.length > 1)
            Wrap(
              spacing: AppSpacing.gutterXs,
              children: [
                for (final x in list)
                  ChoiceChip(
                    label: Text(x.policyNumber),
                    selected: x.id == selected,
                    onSelected: (_) {
                      setState(() => (selected = x.id, schedule = null));
                      _load();
                    },
                  ),
              ],
            ),
          if (ext != null)
            Container(
              key: const Key('extension'),
              margin: const EdgeInsets.only(bottom: AppSpacing.gutterLg),
              padding: const EdgeInsets.all(AppSpacing.gutterLg),
              color: AppColors.primaryContainer,
              child: Text(ext, style: AppText.bodyMd.copyWith(color: AppColors.onPrimaryContainer)),
            ),
          DashCard(
            title: p.productName,
            children: [
              Text(p.policyNumber, style: AppText.monoMd.copyWith(color: AppColors.onSurfaceMuted)),
              const SizedBox(height: AppSpacing.gutterSm),
              _row('Coverage', peso(p.coverageAmount)),
              _row('Term', '${p.termYears} years'),
              _row('Monthly premium', peso(p.monthlyPremium)),
              _row('Start date', day(p.startDate)),
              _row('Status', words(p.status)),
              _row('Agent', p.agentName ?? 'Not assigned'),
              _row(
                'Beneficiaries',
                p.beneficiaries.isEmpty
                    ? 'None listed yet'
                    : p.beneficiaries.map((b) => '${b.name} (${b.relationship}, ${b.sharePercent}%)').join(', '),
              ),
              if (widget.onChat != null && p.agentName != null) ...[
                const SizedBox(height: AppSpacing.gutterSm),
                OutlinedButton(key: const Key('policy-chat'), onPressed: widget.onChat, child: const Text('Chat with agent')),
              ],
            ],
          ),
          DashCard(
            title: 'Premium schedule',
            children: [
              if (s == null) const LinearProgressIndicator(),
              if (s != null) ...[
                Text('${s.items.length} of ${s.total} shown', style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
                for (final i in s.items) _item(i),
                const SizedBox(height: AppSpacing.gutterSm),
                Text('Demo only, simulated. No money moves.', style: AppText.labelSm.copyWith(color: AppColors.onSurfaceMuted)),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.gutterXs),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 130,
          child: Text(label, style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
        ),
        Expanded(child: Text(value, style: AppText.bodySm)),
      ],
    ),
  );

  Widget _item(ScheduleItem i) {
    final moved = i.effectiveDueDate != i.dueDate;
    final (bg, fg) = switch (i.displayStatus) {
      'Paid' => (AppColors.success, AppColors.onSuccess),
      'Overdue' => (AppColors.error, AppColors.onError),
      _ => (AppColors.secondaryContainer, AppColors.onSecondaryContainer),
    };
    return Padding(
      key: Key('item-${i.sequence}'),
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.gutterXs),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Due ${day(i.effectiveDueDate)}${moved ? ' (was ${day(i.dueDate)})' : ''}', style: AppText.bodySm),
                if (i.reasonLabel != null) Text(i.reasonLabel!, style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
                Text(peso(i.amount), style: AppText.bodySm),
              ],
            ),
          ),
          Chip(
            label: Text(i.displayStatus, style: AppText.labelSm.copyWith(color: fg)),
            backgroundColor: bg,
            visualDensity: VisualDensity.compact,
          ),
          if (i.displayStatus != 'Paid') TextButton(onPressed: paying == null ? () => _pay(i) : null, child: const Text('Mark as paid')),
        ],
      ),
    );
  }
}
