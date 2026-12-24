import 'dart:io';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import '../biometric/biometric_lock.dart';
import 'package:flutter/foundation.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../../shared/core_api.dart';
import '../chat/chat_api.dart';
import '../chat/chat_controller.dart';
import '../chat/chat_models.dart';

/// Chat files on the phone (T085c, story B5): JPEG, PNG or PDF up to 5 MB, checked before
/// upload; the server checks the bytes again. Files are never logged.

const maxFileBytes = 5242880;
const typeMessage = 'Only JPEG, PNG or PDF files can be sent.';
const sizeMessage = 'Files can be at most 5 MB.';
const personalNote = 'Do not upload real personal documents.';
const offlineMessage = "We couldn't reach the server. Check your connection and try again.";

const _types = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'pdf': 'application/pdf'};

/// The type the server expects for [name], or null when it is not allowed.
String? mimeFor(String name) {
  final dot = name.lastIndexOf('.');
  return dot < 0 ? null : _types[name.substring(dot + 1).toLowerCase()];
}

/// Why a file cannot be sent, or null when it may go.
String? checkFile(String name, int size) {
  if (mimeFor(name) == null || size == 0) return typeMessage;
  if (size > maxFileBytes) return sizeMessage;
  return null;
}

String formatSize(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).round()} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

/// A file the person picked. [bytes] is null when it was too large to read.
class PickedFile {
  const PickedFile({required this.name, required this.size, this.bytes});
  final String name;
  final int size;
  final Uint8List? bytes;
}

/// A refused upload, with the reason in words.
class AttachmentRefused implements Exception {
  const AttachmentRefused(this.message);
  final String message;
  @override
  String toString() => message;
}

/// The server's reason for a refused upload, in words.
String refusalReason(int? status, Object? body) {
  final error = body is Map ? body['error'] : null;
  final fields = error is Map ? error['fields'] : null;
  final file = fields is Map ? fields['file'] : null;
  final code = error is Map ? error['code'] : null;
  if (file == 'FILE_TOO_LARGE') return sizeMessage;
  if (file == 'FILE_TYPE_NOT_ALLOWED') return typeMessage;
  if (code == 'NO_AGENT_ASSIGNED') return "You're waiting for an agent";
  if (code == 'RATE_LIMITED') return 'Too many files sent. Try again later.';
  if (status == null) return offlineMessage;
  return 'The file was not sent. Try again.';
}

abstract interface class AttachmentApi {
  Future<ChatMessage> upload({
    required String conversationId,
    required PickedFile file,
    required String clientMessageId,
    String caption = '',
    void Function(double fraction)? onProgress,
  });

  /// The file's bytes. Throws [AttachmentRefused] when it is not available.
  Future<Uint8List> download(String attachmentId);
}

class HttpAttachmentApi implements AttachmentApi {
  HttpAttachmentApi(this.api);
  final CoreApi api;

  @override
  Future<ChatMessage> upload({
    required String conversationId,
    required PickedFile file,
    required String clientMessageId,
    String caption = '',
    void Function(double fraction)? onProgress,
  }) async {
    try {
      return await api.run((dio, auth) async {
        // A new form for every try: a sent FormData cannot be sent again after a token refresh.
        final form = FormData.fromMap({
          'clientMessageId': clientMessageId,
          if (caption.isNotEmpty) 'body': caption,
          'file': MultipartFile.fromBytes(file.bytes!, filename: file.name, contentType: DioMediaType.parse(mimeFor(file.name)!)),
        });
        final res = await dio.post<Map<String, Object?>>('/conversations/$conversationId/attachments',
            data: form, options: auth, onSendProgress: (sent, total) => total > 0 ? onProgress?.call(sent / total) : null);
        return ChatMessage.fromJson(res.data!);
      });
    } on DioException catch (e) {
      throw AttachmentRefused(refusalReason(e.response?.statusCode, e.response?.data));
    }
  }

  @override
  Future<Uint8List> download(String attachmentId) async {
    try {
      return await api.run((dio, auth) async {
        final res = await dio.get<List<int>>('/attachments/$attachmentId/content',
            options: auth.copyWith(responseType: ResponseType.bytes));
        return Uint8List.fromList(res.data!);
      });
    } on DioException catch (e) {
      final s = e.response?.statusCode;
      throw AttachmentRefused(s == 403 || s == 404 ? 'This file is not available to you.' : s == null ? offlineMessage : 'Could not open the file. Try again.');
    }
  }
}

/// Where files come from: the photo gallery or the file browser.
abstract interface class FileSource {
  Future<PickedFile?> pick({required bool photo});
}

class DeviceFileSource implements FileSource {
  @override
  Future<PickedFile?> pick({required bool photo}) async {
    final f = await BiometricLock.outsideApp(() => FilePicker.pickFile(
          type: photo ? FileType.image : FileType.custom,
          allowedExtensions: photo ? null : const ['jpg', 'jpeg', 'png', 'pdf'],
        ));
    if (f == null) return null;
    final size = await f.length() ?? 0;
    // Too large: never read it, the check refuses it by size.
    if (size > maxFileBytes) return PickedFile(name: f.name, size: size);
    final bytes = await f.readAsBytes();
    return PickedFile(name: f.name, size: bytes.length, bytes: bytes);
  }
}

/// Opens a PDF in the phone's own viewer.
abstract interface class FileViewer {
  Future<bool> openPdf(String attachmentId, Uint8List bytes);
}

class DeviceFileViewer implements FileViewer {
  @override
  Future<bool> openPdf(String attachmentId, Uint8List bytes) async {
    final dir = Directory('${(await getTemporaryDirectory()).path}/attachments');
    await dir.create(recursive: true);
    // The name on disk comes from the id only; the person's file name stays text in the app.
    final safe = attachmentId.replaceAll(RegExp(r'[^A-Za-z0-9-]'), '');
    final file = File('${dir.path}/$safe.pdf');
    await file.writeAsBytes(bytes, flush: true);
    final res = await OpenFilex.open(file.path, type: 'application/pdf');
    return res.type == ResultType.done;
  }
}

/// What a chat needs to send and open files.
class AttachmentKit {
  const AttachmentKit({required this.api, required this.source, required this.viewer});

  factory AttachmentKit.device(CoreApi api) => AttachmentKit(api: HttpAttachmentApi(api), source: DeviceFileSource(), viewer: DeviceFileViewer());

  final AttachmentApi api;
  final FileSource source;
  final FileViewer viewer;
}

/// The device kit for a chat backed by core-api; null for test doubles of [ChatRest].
AttachmentKit? attachmentKitFor(ChatRest rest) => rest is HttpChatRest ? AttachmentKit.device(rest.api) : null;

/// Upload state for one composer: progress while sending, the last reason a file was refused.
class Attacher extends ChangeNotifier {
  Attacher({required this.kit, required this.chat, this.newId = newClientMessageId});
  final AttachmentKit kit;
  final ChatController chat;
  final String Function() newId;

  double? progress;
  String? error;
  bool _disposed = false;

  bool get busy => progress != null;

  /// Picks one file and sends it with [caption]. True when it was sent.
  Future<bool> pickAndSend({required bool photo, String caption = ''}) async {
    if (busy) return false;
    final PickedFile? file;
    try {
      file = await kit.source.pick(photo: photo);
    } catch (_) {
      _set(() => error = 'Could not read that file.');
      return false;
    }
    if (file == null) return false;
    final reason = checkFile(file.name, file.size);
    if (reason != null || file.bytes == null) {
      _set(() => error = reason ?? sizeMessage);
      return false;
    }
    _set(() {
      error = null;
      progress = 0;
    });
    try {
      final text = caption.trim();
      final m = await kit.api.upload(
        conversationId: chat.conversationId,
        file: file,
        clientMessageId: newId(),
        caption: text.length > 2000 ? text.substring(0, 2000) : text,
        onProgress: (f) => _set(() => progress = f),
      );
      chat.add(m);
      return true;
    } on AttachmentRefused catch (e) {
      _set(() => error = e.message);
      return false;
    } catch (_) {
      _set(() => error = 'The file was not sent. Try again.');
      return false;
    } finally {
      _set(() => progress = null);
    }
  }

  void _set(VoidCallback f) {
    if (_disposed) return;
    f();
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
