import 'package:dart_shared/api/auth/models/agent_status.dart';
import 'package:dart_shared/api/auth/models/availability.dart';
import 'package:dart_shared/api/dashboard/models/claim_client.dart';
import 'package:dart_shared/api/dashboard/models/dashboard.dart';
import 'package:dart_shared/api/dashboard/models/estimate.dart';
import 'package:dart_shared/api/dashboard/models/policy_client.dart';
import 'package:dart_shared/api/dashboard/models/policy_status.dart';
import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';

/// mobile/client-dashboard (T084, story F4, spec 06): the client's Home tab. Same cards and
/// empty states as web T062: agent (or the waiting state), policy, latest estimates, open claims.
class ClientHomeScreen extends StatefulWidget {
  const ClientHomeScreen({super.key, required this.load, this.onOpenChat, this.onOpenPolicy});

  /// GET /dashboard for the signed-in client.
  final Future<ClientDashboard> Function() load;
  final VoidCallback? onOpenChat;

  /// Opens the policy screen (T087).
  final VoidCallback? onOpenPolicy;

  @override
  State<ClientHomeScreen> createState() => _ClientHomeScreenState();
}

String peso(String v) {
  final n = double.tryParse(v) ?? 0;
  final parts = n.toStringAsFixed(2).split('.');
  final whole = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  return '₱$whole.${parts[1]}';
}

const _estimateLabel = {'Draft': 'Draft', 'Sent': 'Sent', 'ChangesRequested': 'Changes requested', 'Approved': 'Approved'};
const _claimLabel = {
  'Draft': 'Draft',
  'Submitted': 'Submitted',
  'UnderReview': 'Under review',
  'NeedsInfo': 'Needs info',
  'Approved': 'Approved',
  'Paid': 'Paid',
  'Rejected': 'Rejected',
};

class _ClientHomeScreenState extends State<ClientHomeScreen> {
  ClientDashboard? data;
  bool failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => failed = false);
    try {
      final d = await widget.load();
      if (mounted) setState(() => data = d);
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (failed) {
      return StateView(title: 'Something went wrong', message: "We couldn't load your home screen.", actionLabel: 'Try again', onAction: _load);
    }
    final d = data;
    if (d == null) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.pageMargin),
        children: [
          _agentCard(d),
          _policyCard(d.policies),
          _estimatesCard(d.draftEstimates),
          _claimsCard(d.openClaims),
        ],
      ),
    );
  }

  Widget _agentCard(ClientDashboard d) {
    final agent = d.agent;
    if (d.agentStatus == AgentStatus.waiting || agent == null) {
      return const DashCard(title: 'Your agent', children: [
        Text("You're waiting for an agent", style: AppText.bodyMd),
        SizedBox(height: AppSpacing.gutterXs),
        _Muted('We\'ll assign one as soon as an agent is available. The AI assistant and estimates still work.'),
      ]);
    }
    final unread = d.unreadMessages == 0
        ? 'No unread messages'
        : '${d.unreadMessages} unread ${d.unreadMessages == 1 ? 'message' : 'messages'}';
    return DashCard(
      title: 'Your agent',
      action: FilledButton(onPressed: widget.onOpenChat, child: const Text('Chat')),
      children: [
        Text(agent.fullName, style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
        _Muted(agent.availability == Availability.available ? 'Available' : 'Away, replies may take longer'),
        const SizedBox(height: AppSpacing.gutterSm),
        Text(unread, key: const Key('unread'), style: AppText.bodySm),
      ],
    );
  }

  Widget _policyCard(List<PolicyClient> policies) {
    final active = policies.where((p) => p.status == PolicyStatus.active).firstOrNull ?? policies.firstOrNull;
    final view = active == null || widget.onOpenPolicy == null ? null : TextButton(onPressed: widget.onOpenPolicy, child: const Text('View'));
    return DashCard(title: 'Your policy', action: view, children: [
      if (active == null)
        const _Muted("You don't have a policy yet. Get an estimate from the Estimate tab.")
      else ...[
        Text(active.policyNumber, style: AppText.monoMd.copyWith(color: AppColors.onSurfaceMuted)),
        Text(active.productName, style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
        Text('${peso(active.coverageAmount.value)} coverage, ${peso(active.monthlyPremium.value)} a month', style: AppText.bodySm),
      ],
    ]);
  }

  Widget _estimatesCard(List<Estimate> estimates) => DashCard(title: 'Latest estimates', children: [
        if (estimates.isEmpty) const _Muted('No estimates yet. Start one from the Estimate tab.'),
        for (final e in estimates.take(3))
          _Row(
            '${peso('${e.coverageAmount}')} for ${e.termYears} years, ${peso(e.monthlyPremium.value)} a month',
            _estimateLabel[e.status.value] ?? e.status.value,
          ),
      ]);

  Widget _claimsCard(List<ClaimClient> claims) => DashCard(title: 'Open claims', children: [
        if (claims.isEmpty) const _Muted('No open claims.'),
        for (final c in claims) _Row('${c.claimNumber ?? 'Draft claim'} on ${c.policyNumber}', _claimLabel[c.status.value] ?? c.status.value),
      ]);
}

/// A dashboard card: title, optional action, body.
class DashCard extends StatelessWidget {
  const DashCard({super.key, required this.title, required this.children, this.action});
  final String title;
  final List<Widget> children;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Card(
        color: AppColors.surfaceCard,
        margin: const EdgeInsets.only(bottom: AppSpacing.gutterLg),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.gutterLg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                Expanded(child: Text(title, style: AppText.titleLg.copyWith(color: AppColors.onSurfaceStrong))),
                if (action != null) action!,
              ]),
              const SizedBox(height: AppSpacing.gutterMd),
              ...children,
            ],
          ),
        ),
      );
}

class _Muted extends StatelessWidget {
  const _Muted(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Text(text, style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted));
}

class _Row extends StatelessWidget {
  const _Row(this.text, this.chip);
  final String text;
  final String chip;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.gutterSm),
        child: Row(children: [
          Expanded(child: Text(text, style: AppText.bodySm)),
          Chip(
            label: Text(chip, style: AppText.labelSm.copyWith(color: AppColors.onSecondaryContainer)),
            backgroundColor: AppColors.secondaryContainer,
            visualDensity: VisualDensity.compact,
          ),
        ]),
      );
}
