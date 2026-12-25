import 'package:dio/dio.dart';

import '../../shared/core_api.dart';

/// mobile/claims data (T088, stories D1, D2).

/// A claim document: name, size and type only (spec 02 D1). `id` is set once the server has it.
typedef ClaimDoc = ({String? id, String fileName, int fileSizeBytes, String mimeType});

class ClaimSummary {
  const ClaimSummary({
    required this.id,
    this.claimNumber,
    this.policyId = '',
    required this.policyNumber,
    required this.claimType,
    required this.amountRequested,
    required this.description,
    required this.status,
    this.eventDate = '',
    this.payoutDueDate,
    this.reasonLabel,
    this.documents = const [],
    this.timeline = const [],
  });

  factory ClaimSummary.fromJson(Map<String, Object?> j) => ClaimSummary(
        id: j['id'] as String,
        claimNumber: j['claimNumber'] as String?,
        policyId: j['policyId'] as String? ?? '',
        policyNumber: j['policyNumber'] as String,
        claimType: j['claimType'] as String,
        amountRequested: j['amountRequested'] as String,
        description: j['description'] as String,
        status: j['status'] as String,
        eventDate: j['eventDate'] as String? ?? '',
        payoutDueDate: j['payoutDueDate'] as String?,
        reasonLabel: j['reasonLabel'] as String?,
        documents: [
          for (final d in ((j['documents'] as List?) ?? []).cast<Map>())
            (id: d['id'] as String?, fileName: d['fileName'] as String, fileSizeBytes: d['fileSizeBytes'] as int, mimeType: d['mimeType'] as String),
        ],
        timeline: [
          for (final t in ((j['timeline'] as List?) ?? []))
            (
              toStatus: (t as Map)['toStatus'] as String,
              note: t['note'] as String?,
              actor: (t['actor'] as Map?)?['fullName'] as String?,
              createdAt: t['createdAt'] as String? ?? '',
            ),
        ],
      );

  final String id;
  final String? claimNumber;
  final String policyId;
  final String policyNumber;
  final String claimType;
  final String amountRequested;
  final String description;
  final String status;
  final String eventDate;
  final String? payoutDueDate;
  final String? reasonLabel;
  final List<ClaimDoc> documents;
  final List<({String toStatus, String? note, String? actor, String createdAt})> timeline;
}

/// A policy a claim can be filed against (D1: only an Active one).
/// [startDate] is the policy's first covered day (YYYY-MM-DD), or '' when not known.
typedef ClaimPolicy = ({String id, String policyNumber, String status, String startDate});

/// A refused claim, with the server's message when it gave one.
/// A 400, 409 or 422 becomes [ClaimRefused] with the server's words. Shared by the client and agent
/// claim screens.
Future<T> claimRefusals<T>(Future<T> Function() call) async {
  try {
    return await call();
  } on DioException catch (e) {
    final status = e.response?.statusCode;
    if (status == 400 || status == 409 || status == 422) {
      final err = (e.response?.data is Map) ? (e.response!.data as Map)['error'] : null;
      final msg = err is Map ? err['message'] : null;
      throw ClaimRefused(msg is String && msg != 'Invalid request' ? msg : 'Check the claim details and try again.');
    }
    rethrow;
  }
}

class ClaimRefused implements Exception {
  const ClaimRefused(this.message);
  final String message;
}

abstract interface class ClaimsApi {
  Future<List<ClaimSummary>> list();
  Future<List<ClaimPolicy>> policies();
  /// Creates the draft (no [id]) or updates it, records [docs] that have no id yet, and returns
  /// the claim as the server has it.
  Future<ClaimSummary> saveDraft({
    String? id,
    required String policyId,
    required String claimType,
    required String eventDate,
    required double amountRequested,
    required String description,
    List<ClaimDoc> docs = const [],
  });
  /// Submit creates the CLM- number (spec 02 D1).
  Future<ClaimSummary> submit(String id);
  Future<ClaimSummary> reply(String id, String note);
}

class HttpClaimsApi implements ClaimsApi {
  HttpClaimsApi(this.core);
  final CoreApi core;

  @override
  Future<List<ClaimSummary>> list() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/claims', options: o);
        return [for (final j in res.data!['items'] as List) ClaimSummary.fromJson(j as Map<String, Object?>)];
      });

  @override
  Future<List<ClaimPolicy>> policies() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/policies', options: o);
        return [
          for (final j in (res.data!['items'] as List).cast<Map<String, Object?>>())
            (id: j['id'] as String, policyNumber: j['policyNumber'] as String, status: j['status'] as String? ?? 'Active', startDate: j['startDate'] as String? ?? ''),
        ];
      });

  Future<T> _refusals<T>(Future<T> Function() call) => claimRefusals(call);

  @override
  Future<ClaimSummary> saveDraft({
    String? id,
    required String policyId,
    required String claimType,
    required String eventDate,
    required double amountRequested,
    required String description,
    List<ClaimDoc> docs = const [],
  }) =>
      core.run((dio, o) => _refusals(() async {
            final fields = {'claimType': claimType, 'eventDate': eventDate, 'amountRequested': amountRequested, 'description': description};
            var claimId = id;
            if (claimId == null) {
              final created = await dio.post<Map<String, Object?>>('/claims', data: {'policyId': policyId, ...fields}, options: o);
              claimId = created.data!['id'] as String;
            } else {
              await dio.patch<Map<String, Object?>>('/claims/$claimId', data: fields, options: o);
            }
            for (final d in docs.where((d) => d.id == null)) {
              await dio.post<Map<String, Object?>>(
                '/claims/$claimId/documents',
                data: {'fileName': d.fileName, 'fileSizeBytes': d.fileSizeBytes, 'mimeType': d.mimeType},
                options: o,
              );
            }
            final res = await dio.get<Map<String, Object?>>('/claims/$claimId', options: o);
            return ClaimSummary.fromJson(res.data!);
          }));

  @override
  Future<ClaimSummary> submit(String id) => core.run((dio, o) => _refusals(() async {
        final res = await dio.post<Map<String, Object?>>('/claims/$id/submit', options: o);
        return ClaimSummary.fromJson(res.data!);
      }));

  @override
  Future<ClaimSummary> reply(String id, String note) => core.run((dio, o) => _refusals(() async {
        final res = await dio.post<Map<String, Object?>>('/claims/$id/reply', data: {'note': note}, options: o);
        return ClaimSummary.fromJson(res.data!);
      }));
}
