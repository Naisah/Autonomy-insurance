// T085c chat attachments on the phone: checks before upload, server reasons, progress then a
// chip, image preview, PDF to the phone's viewer, none while waiting. Network and picker are fakes.
import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/chat-attachments/attachments.dart';
import 'package:mobile/features/chat/chat_controller.dart';
import 'package:mobile/features/chat/chat_models.dart';
import 'package:mobile/features/chat/chat_view.dart';

import '../chat/fakes.dart';

// A 1x1 transparent PNG, so the preview can decode it.
final png = Uint8List.fromList([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, //
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, //
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

ChatMessage stored({String body = '', ChatAttachment? file}) => ChatMessage(
      id: 'srv-file-1',
      conversationId: 'conv-1',
      body: body,
      createdAt: DateTime.utc(2026, 12, 24, 1).toIso8601String(),
      senderId: 'elena',
      senderName: 'Elena Rostova',
      clientMessageId: 'f1',
      attachment: file ?? const ChatAttachment(id: 'a1', fileName: 'receipt.png', mimeType: 'image/png', sizeBytes: 2048),
    );

class FakeApi implements AttachmentApi {
  final uploads = <({String name, String caption})>[];
  final downloads = <String>[];
  Completer<ChatMessage>? pending;
  void Function(double)? progress;
  Object? refuse;

  @override
  Future<ChatMessage> upload({required String conversationId, required PickedFile file, required String clientMessageId, String caption = '', void Function(double fraction)? onProgress}) {
    uploads.add((name: file.name, caption: caption));
    if (refuse != null) return Future.error(refuse!);
    progress = onProgress;
    pending = Completer<ChatMessage>();
    return pending!.future;
  }

  @override
  Future<Uint8List> download(String attachmentId) async {
    downloads.add(attachmentId);
    return png;
  }
}

class FakeSource implements FileSource {
  PickedFile? next;
  bool? askedPhoto;
  @override
  Future<PickedFile?> pick({required bool photo}) async {
    askedPhoto = photo;
    return next;
  }
}

class FakeViewer implements FileViewer {
  final opened = <String>[];
  @override
  Future<bool> openPdf(String attachmentId, Uint8List bytes) async {
    opened.add(attachmentId);
    return true;
  }
}

void main() {
  late FakeApi api;
  late FakeSource source;
  late FakeViewer viewer;
  FakeTransport? transport;
  ChatController? controller;

  Future<void> pump(WidgetTester t, {List<ChatMessage> history = const [], String? disabled, bool attachments = true}) async {
    api = FakeApi();
    source = FakeSource();
    viewer = FakeViewer();
    transport = FakeTransport(online: true);
    final c = controller = ChatController(
      conversationId: 'conv-1',
      me: (id: 'elena', fullName: 'Elena Rostova', role: 'Client'),
      rest: FakeRest(pages: [HistoryPage(history, false)]),
      transport: transport!,
    );
    final kit = AttachmentKit(api: api, source: source, viewer: viewer);
    await t.pumpWidget(MaterialApp(
        home: Scaffold(body: ChatView(key: UniqueKey(), controller: c, disabledReason: disabled, attachments: attachments ? kit : null))));
    await t.pumpAndSettle();
  }

  Future<void> attach(WidgetTester t, {required String choice}) async {
    await t.tap(find.byTooltip('Attach'));
    await t.pumpAndSettle();
    await t.tap(find.text(choice));
    await t.pumpAndSettle();
  }

  tearDown(() {
    controller?.dispose();
    transport?.dispose();
    controller = null;
    transport = null;
  });

  test('checkFile allows JPEG, PNG and PDF up to 5 MB', () {
    expect(checkFile('a.jpg', 10), isNull);
    expect(checkFile('a.PNG', 10), isNull);
    expect(checkFile('a.pdf', maxFileBytes), isNull);
    expect(checkFile('a.pdf', maxFileBytes + 1), sizeMessage);
    expect(checkFile('notes.txt', 10), typeMessage);
    expect(checkFile('pdf', 10), typeMessage);
    expect(refusalReason(400, {'error': {'code': 'VALIDATION', 'fields': {'file': 'FILE_TYPE_NOT_ALLOWED'}}}), typeMessage);
    expect(refusalReason(null, null), offlineMessage);
  });

  testWidgets('a rejected type and an oversize file show the reason and send nothing', (t) async {
    await pump(t);
    source.next = PickedFile(name: 'notes.txt', size: 5, bytes: Uint8List(5));
    await attach(t, choice: 'File');
    expect(find.text(typeMessage), findsOneWidget);
    source.next = const PickedFile(name: 'big.pdf', size: maxFileBytes + 1);
    await attach(t, choice: 'File');
    expect(find.text(sizeMessage), findsOneWidget);
    expect(api.uploads, isEmpty);
  });

  testWidgets('shows the server reason when the server refuses the file', (t) async {
    await pump(t);
    api.refuse = const AttachmentRefused(typeMessage);
    source.next = PickedFile(name: 'fake.png', size: 3, bytes: Uint8List(3));
    await attach(t, choice: 'Photo');
    expect(source.askedPhoto, isTrue);
    expect(find.text(typeMessage), findsOneWidget);
  });

  testWidgets('uploads with progress and the caption, then shows a chip once', (t) async {
    await pump(t);
    await t.enterText(find.byType(TextField), 'For my claim');
    source.next = PickedFile(name: 'receipt.png', size: png.length, bytes: png);
    await attach(t, choice: 'Photo');
    api.progress!(0.4);
    await t.pump();
    expect(find.text('Uploading… 40%'), findsOneWidget);
    expect(api.uploads.single, (name: 'receipt.png', caption: 'For my claim'));
    api.pending!.complete(stored(body: 'For my claim'));
    await t.pumpAndSettle();
    expect(find.textContaining('Uploading'), findsNothing);
    expect(find.text('receipt.png'), findsOneWidget);
    expect(find.text('2 KB · Preview'), findsOneWidget);
    expect(find.text('For my claim'), findsOneWidget);
    expect(t.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
    transport!.push(stored(body: 'For my claim'));
    await t.pumpAndSettle();
    expect(find.text('receipt.png'), findsOneWidget);
  });

  testWidgets('an image opens a preview; a PDF goes to the phone viewer', (t) async {
    await pump(t, history: [
      stored(),
      ChatMessage(
          id: 'srv-file-2',
          conversationId: 'conv-1',
          body: '',
          createdAt: DateTime.utc(2026, 12, 24, 2).toIso8601String(),
          senderId: 'agent-1',
          senderName: 'Maya Santos',
          attachment: const ChatAttachment(id: 'a2', fileName: 'report.pdf', mimeType: 'application/pdf', sizeBytes: 4096)),
    ]);
    await t.tap(find.text('receipt.png'));
    await t.pumpAndSettle();
    expect(api.downloads, ['a1']);
    expect(find.byType(Dialog), findsOneWidget);
    expect(find.byType(Image), findsOneWidget);
    await t.tap(find.text('Close'));
    await t.pumpAndSettle();
    expect(find.byType(Dialog), findsNothing);
    await t.tap(find.text('report.pdf'));
    await t.pumpAndSettle();
    expect(viewer.opened, ['a2']);
    expect(find.byType(Dialog), findsNothing);
  });

  testWidgets('no Attach while the client waits, nor when the chat has no attachments', (t) async {
    await pump(t, disabled: "You're waiting for an agent");
    expect(find.byTooltip('Attach'), findsNothing);
    await t.pumpWidget(const SizedBox());
    controller!.dispose();
    transport!.dispose();
    await pump(t, attachments: false);
    expect(find.byTooltip('Attach'), findsNothing);
  });
}
