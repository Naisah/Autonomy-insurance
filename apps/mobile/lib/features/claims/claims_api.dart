import 'package:dio/dio.dart';

import '../../shared/core_api.dart';

/// mobile/claims data (T088, stories D1, D2).

class ClaimSummary {
  const ClaimSummary({
    required this.id,
    this.claimNumber,
    required this.policyNumber,
    required this.claimType,
    required this.amountRequested,
    required this.description,
    required this.status,
    this.payoutDueDate,
    this.reasonLabel,
    this.timeline = const [],
  });

  factory ClaimSummary.fromJson(Map<String, Object?> j) => ClaimSummary(
        id: j['id'] as String,
        claimNumber: j['claimNumber'] as String?,
        policyNumber: j['policyNumber'] as String,
        claimType: j['claimType'] as String,
        amountRequested: j['amountRequested'] as String,
        description: j['description'] as String,
        status: j['status'] as String,
        payoutDueDate: j['payoutDueDate'] as String?,
        reasonLabel: j['reasonLabel'] as String?,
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
  final String policyNumber;
  final String claimType;
  final String amountRequested;
  final String description;
  final String status;
  final String? payoutDueDate;
  final String? reasonLabel;
  final List<({String toStatus, String? note, String? actor, String createdAt})> timeline;
}

/// A policy a claim can be filed against.
typedef ClaimPolicy = ({String id, String policyNumber});

/// A refused claim, with the server's message when it gave one.
class ClaimRefused implements Exception {
  const ClaimRefused(this.message);
  final String message;
}

abstract interface class ClaimsApi {
  Future<List<ClaimSummary>> list();
  Future<List<ClaimPolicy>> policies();
  Future<ClaimSummary> fileAndSubmit({
    required String policyId,
    required String claimType,
    required String eventDate,
    required double amountRequested,
    required String description,
  });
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
            (id: j['id'] as String, policyNumber: j['policyNumber'] as String),
        ];
      });

  @override
  Future<ClaimSummary> fileAndSubmit({
    required String policyId,
    required String claimType,
    required String eventDate,
    required double amountRequested,
    required String description,
  }) =>
      core.run((dio, o) async {
        final Response<Map<String, Object?>> created;
        try {
          created = await dio.post<Map<String, Object?>>(
          '/claims',
          data: {
            'policyId': policyId,
            'claimType': claimType,
            'eventDate': eventDate,
            'amountRequested': amountRequested,
            'description': description,
          },
          options: o,
        );
        } on DioException catch (e) {
          final status = e.response?.statusCode;
          if (status == 400 || status == 409 || status == 422) {
            final err = (e.response?.data is Map) ? (e.response!.data as Map)['error'] : null;
            final msg = err is Map ? err['message'] : null;
            throw ClaimRefused(msg is String && msg != 'Invalid request' ? msg : 'Check the claim details and try again.');
          }
          rethrow;
        }
        final id = created.data!['id'] as String;
        final sub = await dio.post<Map<String, Object?>>('/claims/$id/submit', options: o);
        return ClaimSummary.fromJson(sub.data!);
      });

  @override
  Future<ClaimSummary> reply(String id, String note) => core.run((dio, o) async {
        final res = await dio.post<Map<String, Object?>>('/claims/$id/reply', data: {'note': note}, options: o);
        return ClaimSummary.fromJson(res.data!);
      });
}
