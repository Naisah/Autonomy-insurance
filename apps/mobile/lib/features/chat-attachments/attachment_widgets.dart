import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../chat/chat_models.dart';
import 'attachments.dart';

/// The Attach button: asks Photo or File, then sends the pick with the draft as caption.
class AttachButton extends StatelessWidget {
  const AttachButton({super.key, required this.attacher, required this.caption, required this.onSent});
  final Attacher attacher;
  final String Function() caption;
  final VoidCallback onSent;

  Future<void> _choose(BuildContext context) async {
    final photo = await showModalBottomSheet<bool>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_outlined), title: const Text('Photo'), onTap: () => Navigator.pop(context, true)),
          ListTile(
              leading: const Icon(Icons.description_outlined),
              title: const Text('File'),
              subtitle: const Text('JPEG, PNG or PDF'),
              onTap: () => Navigator.pop(context, false)),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.gutterMd),
            child: Text('Up to 5 MB. $personalNote', style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
          ),
        ]),
      ),
    );
    if (photo == null) return;
    if (await attacher.pickAndSend(photo: photo, caption: caption())) onSent();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: attacher,
        builder: (context, _) => IconButton(
          tooltip: 'Attach',
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          onPressed: attacher.busy ? null : () => _choose(context),
          icon: const Icon(Icons.attach_file),
        ),
      );
}

/// Upload progress and the last refusal, shown above the composer.
class AttachStatus extends StatelessWidget {
  const AttachStatus({super.key, required this.attacher});
  final Attacher attacher;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: attacher,
        builder: (context, _) {
          final p = attacher.progress;
          final e = attacher.error;
          if (p == null && e == null) return const SizedBox.shrink();
          return Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.gutterMd, AppSpacing.gutterXs, AppSpacing.gutterMd, 0),
            child: p != null
                ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Uploading… ${(p * 100).round()}%', style: AppText.labelSm.copyWith(color: AppColors.onSurfaceMuted)),
                    const SizedBox(height: AppSpacing.gutterXs),
                    LinearProgressIndicator(value: p, semanticsLabel: 'Upload progress'),
                  ])
                : Text(e!, style: AppText.labelSm.copyWith(color: AppColors.error)),
          );
        },
      );
}

/// A file in the thread: name and size. Images open a preview, PDFs open in the phone's viewer.
class AttachmentChip extends StatefulWidget {
  const AttachmentChip({super.key, required this.attachment, required this.mine, this.kit});
  final ChatAttachment attachment;
  final bool mine;
  final AttachmentKit? kit;

  @override
  State<AttachmentChip> createState() => _AttachmentChipState();
}

class _AttachmentChipState extends State<AttachmentChip> {
  bool opening = false;

  Future<void> _open() async {
    final kit = widget.kit;
    if (kit == null || opening) return;
    final a = widget.attachment;
    final messenger = ScaffoldMessenger.maybeOf(context);
    setState(() => opening = true);
    try {
      final bytes = await kit.api.download(a.id);
      if (!mounted) return;
      if (a.isImage) {
        await showDialog<void>(
          context: context,
          builder: (context) => Dialog(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Padding(
                padding: const EdgeInsets.all(AppSpacing.gutterSm),
                child: Row(children: [
                  Expanded(child: Text(a.fileName, style: AppText.labelLg, overflow: TextOverflow.ellipsis)),
                  TextButton(onPressed: () => Navigator.pop(context), child: const Text('Close')),
                ]),
              ),
              Flexible(child: InteractiveViewer(child: Image.memory(bytes, semanticLabel: a.fileName, fit: BoxFit.contain))),
            ]),
          ),
        );
      } else if (!await kit.viewer.openPdf(a.id, bytes)) {
        messenger?.showSnackBar(const SnackBar(content: Text('No app on this phone can open PDF files.')));
      }
    } on AttachmentRefused catch (e) {
      messenger?.showSnackBar(SnackBar(content: Text(e.message)));
    } catch (_) {
      messenger?.showSnackBar(const SnackBar(content: Text('Could not open the file. Try again.')));
    } finally {
      if (mounted) setState(() => opening = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.attachment;
    final color = widget.mine ? AppColors.onPrimaryContainer : AppColors.onSurface;
    final action = opening ? 'Opening…' : (a.isImage ? 'Preview' : 'Open');
    return Semantics(
      button: true,
      label: '${a.isImage ? 'Preview' : 'Open'} ${a.fileName}, ${formatSize(a.sizeBytes)}',
      excludeSemantics: true,
      child: InkWell(
        onTap: widget.kit == null ? null : _open,
        borderRadius: BorderRadius.circular(AppRadius.sm),
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          margin: const EdgeInsets.only(top: AppSpacing.gutterXs),
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterSm, vertical: AppSpacing.gutterXs),
          decoration: BoxDecoration(border: Border.all(color: color.withValues(alpha: 0.4)), borderRadius: BorderRadius.circular(AppRadius.sm)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(a.isImage ? Icons.image_outlined : Icons.picture_as_pdf_outlined, color: color, size: 20),
            const SizedBox(width: AppSpacing.gutterSm),
            Flexible(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text(a.fileName, style: AppText.labelLg.copyWith(color: color), overflow: TextOverflow.ellipsis),
                Text('${formatSize(a.sizeBytes)} · $action', style: AppText.labelSm.copyWith(color: color)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
