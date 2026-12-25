import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import '../../shared/words.dart';
import '../chat-attachments/attachments.dart' show DeviceFileSource, FileSource, maxFileBytes;
import '../dashboard/client_home_screen.dart' show peso;
import '../policy/policy_screen.dart' show day;
import 'claims_api.dart';

/// mobile/claims screen (T088, stories D1, D2): list, file or continue a draft (steps policy,
/// details, documents, review), details with documents and timeline, Needs info reply.
class ClaimsScreen extends StatefulWidget {
  const ClaimsScreen({super.key, required this.api, this.files});
  final ClaimsApi api;
  /// Where claim documents are picked from; the phone's file browser unless a test gives one.
  final FileSource? files;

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

  /// [quiet]: a refresh after an action. When it fails (no network), the list on screen stays and
  /// the action's own message shows; it used to swap the whole screen for "Could not load claims".
  Future<void> _load({bool quiet = false}) async {
    if (!quiet) setState(() => _failed = false);
    try {
      final rows = await widget.api.list();
      if (!mounted) return;
      setState(() {
        _items = rows;
        // Keep the open claim in step with the list (an agent may have decided it meanwhile).
        final open = _selected;
        if (open != null) _selected = rows.where((r) => r.id == open.id).firstOrNull ?? open;
      });
    } catch (_) {
      if (mounted && !(quiet && _items != null)) setState(() => _failed = true);
    }
  }

  // The reply was not guarded: a double tap sent it twice (the second was refused, as the claim had
  // moved on), and any failure was an uncaught error the client never saw.
  bool _replying = false;

  Future<void> _sendReply(String id) async {
    final text = _reply.text.trim();
    if (text.isEmpty || _replying) return;
    setState(() => _replying = true);
    try {
      final updated = await widget.api.reply(id, text);
      if (!mounted) return;
      _reply.clear();
      setState(() => _selected = updated);
    } on ClaimRefused catch (e) {
      _say(e.message);
    } catch (_) {
      _say('Could not send your reply. Please try again.');
    } finally {
      if (mounted) setState(() => _replying = false);
    }
    await _load(quiet: true);
  }

  void _say(String text) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(text)));

  // True from the tap until the form closes. A second tap while the policies load would otherwise
  // open a second form under the first, which could file the same claim twice.
  bool _opening = false;

  /// Opens the claim form for a new claim, or for [draft] to continue it.
  Future<void> _openFileClaim({ClaimSummary? draft}) async {
    if (_opening) return;
    _opening = true;
    try {
      await _openFileClaimOnce(draft: draft);
    } finally {
      _opening = false;
    }
  }

  Future<void> _openFileClaimOnce({ClaimSummary? draft}) async {
    List<ClaimPolicy> policies;
    try {
      policies = await widget.api.policies();
    } catch (_) {
      _say('Could not load your policies. Please try again.');
      return;
    }
    if (!mounted) return;
    if (draft == null && !policies.any((p) => p.status == 'Active')) {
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
    // When saving fails (no network, or the server refuses), the form opens again with what the
    // client typed. It used to close for good, so a dropped connection during Submit lost the claim.
    _ClaimForm? entered;
    while (mounted) {
      final form = await showDialog<_ClaimForm>(
        context: context,
        builder: (_) => _FileClaimDialog(policies: policies, draft: draft, entered: entered, files: widget.files ?? DeviceFileSource()),
      );
      if (form == null) break;
      entered = form;
      try {
        final saved = await widget.api.saveDraft(
          id: draft?.id,
          policyId: form.policyId,
          claimType: form.claimType,
          eventDate: form.eventDate,
          amountRequested: form.amount,
          description: form.description,
          docs: form.docs,
        );
        // Saved: a retry after a failed submit continues this draft and its uploaded documents.
        draft = saved;
        entered = (
          policyId: form.policyId,
          claimType: form.claimType,
          eventDate: form.eventDate,
          amount: form.amount,
          description: form.description,
          docs: saved.documents,
          submit: form.submit,
        );
        if (form.submit) {
          final filed = await widget.api.submit(saved.id);
          _say(filed.claimNumber == null ? 'Claim submitted.' : 'Claim ${filed.claimNumber} submitted.');
          if (mounted) setState(() => _selected = filed);
        } else {
          _say('Draft saved. Tap it in the list to continue.');
          if (mounted) setState(() => _selected = saved);
        }
        break;
      } on ClaimRefused catch (e) {
        _say(e.message);
      } catch (_) {
        _say(form.submit ? 'Could not file the claim. Check your connection and try again.' : 'Could not save the draft. Check your connection and try again.');
      }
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
                  Text(_selected!.claimNumber == null ? 'Draft claim · ${words(_selected!.claimType)}' : '${_selected!.claimNumber} (${words(_selected!.status)})', style: AppText.titleMd),
                  const SizedBox(height: AppSpacing.gutterXs),
                  Text(_selected!.description, style: AppText.bodyMd),
                  // Spec 02 D2: the details show the documents (names and sizes).
                  const SizedBox(height: AppSpacing.gutterXs),
                  Text(
                    'Documents: ${_selected!.documents.isEmpty ? 'none' : _selected!.documents.map((d) => '${d.fileName} (${fileSize(d.fileSizeBytes)})').join(', ')}',
                    style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
                  ),
                  if (_selected!.status == 'Draft') ...[
                    const SizedBox(height: AppSpacing.gutterSm),
                    FilledButton(
                      key: const Key('claim-continue'),
                      onPressed: () => _openFileClaim(draft: _selected),
                      child: const Text('Continue draft'),
                    ),
                  ],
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
                            maxLength: 1000,
                            decoration: const InputDecoration(labelText: 'Reply', border: OutlineInputBorder()),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.gutterSm),
                        FilledButton(
                          key: const Key('claim-reply-send'),
                          onPressed: _replying ? null : () => _sendReply(_selected!.id),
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

/// The form's answer: the fields, the documents, and whether to submit or only save the draft.
typedef _ClaimForm = ({String policyId, String claimType, String eventDate, double amount, String description, List<ClaimDoc> docs, bool submit});

String _isoDay(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// "2048" bytes as "2 KB", "5242880" as "5.0 MB".
String fileSize(int n) => n >= 1024 * 1024 ? '${(n / 1024 / 1024).toStringAsFixed(1)} MB' : '${(n / 1024).round().clamp(1, 1024)} KB';

const _mimeByExt = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'pdf': 'application/pdf'};

/// The claim form (spec 02 D1): 1 policy, 2 details, 3 documents (optional), then 4 review before
/// Submit. Save draft keeps it as a Draft. It owns its text controllers, so they live until the
/// dialog has closed.
class _FileClaimDialog extends StatefulWidget {
  const _FileClaimDialog({required this.policies, required this.files, this.draft, this.entered});
  final List<ClaimPolicy> policies;
  final FileSource files;
  final ClaimSummary? draft;

  /// What the client typed before a save that failed; it wins over [draft].
  final _ClaimForm? entered;

  @override
  State<_FileClaimDialog> createState() => _FileClaimDialogState();
}

class _FileClaimDialogState extends State<_FileClaimDialog> {
  late final _amount = TextEditingController(
    text: widget.entered != null ? _plain(widget.entered!.amount.toStringAsFixed(2)) : widget.draft == null ? '' : _plain(widget.draft!.amountRequested),
  );
  late final _description = TextEditingController(text: widget.entered?.description ?? widget.draft?.description ?? '');
  // A new claim offers active policies; a draft keeps its own policy even if it has lapsed since.
  late final List<ClaimPolicy> _choices = [
    for (final p in widget.policies)
      if (p.status == 'Active' || p.id == widget.draft?.policyId) p,
  ];
  late String _policyId = widget.entered != null && _choices.any((p) => p.id == widget.entered!.policyId)
      ? widget.entered!.policyId
      : widget.draft?.policyId.isNotEmpty == true && _choices.any((p) => p.id == widget.draft!.policyId)
          ? widget.draft!.policyId
          : _choices.first.id;
  bool get _inactive => widget.policies.any((p) => p.id == _policyId && p.status != 'Active');
  late String _claimType = widget.entered?.claimType ?? widget.draft?.claimType ?? 'CriticalIllness';
  // Spec 02 D1: the client names the event date (not in the future).
  late DateTime _eventDate = widget.entered != null
      ? DateTime.parse(widget.entered!.eventDate)
      : widget.draft?.eventDate.isNotEmpty == true
          ? DateTime.parse(widget.draft!.eventDate)
          : DateUtils.dateOnly(DateTime.now());
  late final List<ClaimDoc> _docs = [...?(widget.entered?.docs ?? widget.draft?.documents)];
  bool _review = false;

  @override
  void initState() {
    super.initState();
    // The starting values, to tell whether the back button would lose anything.
    _startAmount = _amount.text;
    _startDescription = _description.text;
    _startDocs = _docs.length;
  }
  String? _amountError;
  String? _descError;
  String? _docError;

  static String _plain(String money) {
    final v = double.tryParse(money) ?? 0;
    return v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
  }

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  double? get _amountValue => double.tryParse(_amount.text.trim());

  bool _check() {
    final amount = _amountValue;
    setState(() {
      _amountError = amount == null || amount <= 0 ? 'Enter an amount above ₱0' : null;
      _descError = _description.text.trim().isEmpty ? 'Describe what happened' : null;
    });
    return _amountError == null && _descError == null;
  }

  void _finish({required bool submit}) => Navigator.of(context).pop<_ClaimForm>((
        policyId: _policyId,
        claimType: _claimType,
        eventDate: _isoDay(_eventDate),
        amount: _amountValue!,
        description: _description.text.trim(),
        docs: List.of(_docs),
        submit: submit,
      ));

  Future<void> _addDocument() async {
    final f = await widget.files.pick(photo: false);
    if (f == null || !mounted) return;
    final ext = f.name.contains('.') ? f.name.split('.').last.toLowerCase() : '';
    final mime = _mimeByExt[ext];
    if (mime == null || f.size <= 0 || f.size > maxFileBytes) {
      setState(() => _docError = '${f.name}: only JPEG, PNG or PDF files up to 5 MB.');
      return;
    }
    setState(() {
      _docError = null;
      _docs.add((id: null, fileName: f.name, fileSizeBytes: f.size, mimeType: mime));
    });
  }

  Future<void> _pickEventDate() async {
    final today = DateUtils.dateOnly(DateTime.now());
    // Events before the policy started are not covered (BUG-2026-12-25-1).
    final start = DateTime.tryParse(widget.policies.firstWhere((p) => p.id == _policyId).startDate);
    final first = start == null || start.isAfter(today) ? DateTime(2000) : start;
    final initial = _eventDate.isAfter(today) ? today : _eventDate;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isBefore(first) ? first : initial,
      firstDate: first,
      lastDate: today,
      helpText: first == start ? 'When did it happen? Covered from ${day(widget.policies.firstWhere((p) => p.id == _policyId).startDate)}' : 'When did it happen?',
    );
    if (picked != null) setState(() => _eventDate = picked);
  }

  Widget _step(String text) => Padding(
        padding: const EdgeInsets.only(top: AppSpacing.gutterSm),
        child: Align(alignment: Alignment.centerLeft, child: Text(text, style: AppText.labelLg)),
      );

  Widget _row(String label, String value) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.gutterXs),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: AppText.labelSm.copyWith(color: AppColors.onSurfaceMuted)),
            Text(value, style: AppText.bodyMd),
          ],
        ),
      );

  /// The form fills the screen: in a dialog the phone keyboard left only a sliver of the fields
  /// visible above the buttons (seen on the emulator). The buttons stay at the bottom, above the
  /// keyboard, and the fields scroll.
  Widget _page({required String title, required Widget body, required List<Widget> actions}) => Dialog.fullscreen(
        // The phone's back button closed the form at once, losing what was typed, and on the review
        // step it closed the whole form instead of going back to the fields.
        child: PopScope(
          canPop: false,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop) _onBack();
          },
          child: Scaffold(
          appBar: AppBar(title: Text(title), automaticallyImplyLeading: false),
          body: SingleChildScrollView(padding: const EdgeInsets.all(AppSpacing.gutterMd), child: body),
          bottomNavigationBar: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterSm),
              child: Wrap(alignment: WrapAlignment.end, spacing: AppSpacing.gutterSm, runSpacing: AppSpacing.gutterXs, children: actions),
            ),
          ),
        ),
        ),
      );

  late final String _startAmount;
  late final String _startDescription;
  late final int _startDocs;
  bool get _dirty => _amount.text != _startAmount || _description.text != _startDescription || _docs.length != _startDocs;

  Future<void> _onBack() async {
    if (_review) {
      setState(() => _review = false);
      return;
    }
    final navigator = Navigator.of(context);
    if (!_dirty) {
      navigator.pop();
      return;
    }
    final discard = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Discard this claim?'),
        content: const Text('What you typed is not saved. Save a draft to finish it later.'),
        actions: [
          TextButton(key: const Key('claim-keep-editing'), onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep editing')),
          FilledButton(key: const Key('claim-discard'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Discard')),
        ],
      ),
    );
    if (discard == true && mounted) navigator.pop();
  }

  @override
  Widget build(BuildContext context) {
    if (_review) {
      final policy = _choices.firstWhere((p) => p.id == _policyId).policyNumber;
      return _page(
        title: '4. Review your claim',
        body: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _row('Policy', policy),
              _row('Claim type', words(_claimType)),
              _row('Event date', day(_isoDay(_eventDate))),
              _row('Amount requested', peso('$_amountValue')),
              _row('Description', _description.text.trim()),
              _row('Documents', _docs.isEmpty ? 'None' : _docs.map((d) => '${d.fileName} (${fileSize(d.fileSizeBytes)})').join(', ')),
              if (_inactive)
                Text(
                  'This policy is no longer active, so the claim cannot be submitted. Ask your agent for help.',
                  style: AppText.bodySm.copyWith(color: AppColors.error),
                ),
            ],
          ),
        actions: [
          TextButton(key: const Key('claim-back'), onPressed: () => setState(() => _review = false), child: const Text('Back')),
          FilledButton(key: const Key('claim-submit'), onPressed: _inactive ? null : () => _finish(submit: true), child: const Text('Submit')),
        ],
      );
    }
    return _page(
      title: widget.draft == null ? 'File a claim' : 'Continue your draft',
      body: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _step('1. Policy'),
            DropdownButtonFormField<String>(
              key: const Key('claim-policy'),
              initialValue: _policyId,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Policy'),
              items: [for (final p in _choices) DropdownMenuItem(value: p.id, child: Text(p.policyNumber))],
              // A draft keeps its policy: the server does not move a claim to another one.
              onChanged: widget.draft != null ? null : (v) => setState(() => _policyId = v ?? _policyId),
            ),
            _step('2. Details'),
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
            _step('3. Documents (optional)'),
            Text(
              'JPEG, PNG or PDF, up to 5 MB each. Only the file name and size are kept in this demo. Do not use real personal documents.',
              style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
            ),
            for (final d in _docs)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: const Icon(Icons.description_outlined),
                title: Text(d.fileName),
                subtitle: Text(fileSize(d.fileSizeBytes)),
                // Recorded documents stay: the demo never edits or deletes them.
                trailing: d.id != null
                    ? null
                    : IconButton(
                        tooltip: 'Remove ${d.fileName}',
                        icon: const Icon(Icons.close),
                        onPressed: () => setState(() => _docs.remove(d)),
                      ),
              ),
            if (_docError != null) Text(_docError!, style: AppText.bodySm.copyWith(color: AppColors.error)),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                key: const Key('claim-add-document'),
                onPressed: _addDocument,
                icon: const Icon(Icons.attach_file),
                label: const Text('Add document'),
              ),
            ),
          ],
        ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
        OutlinedButton(
          key: const Key('claim-save-draft'),
          onPressed: () {
            if (_check()) _finish(submit: false);
          },
          child: const Text('Save draft'),
        ),
        FilledButton(
          key: const Key('claim-review'),
          onPressed: () {
            if (_check()) setState(() => _review = true);
          },
          child: const Text('Review'),
        ),
      ],
    );
  }
}
