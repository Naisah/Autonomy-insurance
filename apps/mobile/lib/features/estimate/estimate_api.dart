import 'package:dart_shared/premium.dart';
import 'package:dio/dio.dart';

import '../../shared/core_api.dart';

export 'package:dart_shared/premium.dart' show PremiumRate, defaultRate;

/// mobile/client-estimate data (T086): contract Estimate as a plain model, the breakdown on the
/// device, and the client estimate routes.

class EstimateInputs {
  const EstimateInputs(this.age, this.coverageAmount, this.termYears);
  final int age;
  final int coverageAmount;
  final int termYears;
  Map<String, Object> toJson() => {'age': age, 'coverageAmount': coverageAmount, 'termYears': termYears};
}

class Breakdown {
  const Breakdown(this.base, this.ageAdjustment, this.termAdjustment, this.monthlyPremium);
  final String base;
  final String ageAdjustment;
  final String termAdjustment;
  final String monthlyPremium;
}

/// Live premium from dart_shared with the same split as the server: base, age adjustment and
/// term adjustment add up to the total. No discount line. [rate] is the Admin's current rate.
Breakdown breakdownOf(EstimateInputs i, [PremiumRate rate = defaultRate]) {
  final s = premiumSteps(age: i.age, coverageAmount: i.coverageAmount, termYears: i.termYears, rate: rate);
  return Breakdown(formatMoney(s.base), formatMoney(s.afterAge - s.base), formatMoney(s.total - s.afterAge), formatMoney(s.total));
}

/// Range messages, the same words the server returns in `fields`.
({EstimateInputs? inputs, Map<String, String> errors}) validateInputs(String age, String coverage, int term) {
  final errors = <String, String>{};
  final a = int.tryParse(age.trim());
  final c = int.tryParse(coverage.replaceAll(RegExp(r'[,\s₱]'), ''));
  if (a == null || a < minAge || a > maxAge) errors['age'] = 'Age must be 18 to 65';
  if (c == null || c < minCoverage || c > maxCoverage) errors['coverageAmount'] = 'Coverage must be ₱500,000 to ₱20,000,000';
  if (!termYearsAllowed.contains(term)) errors['termYears'] = 'Term must be 10, 20 or 30 years';
  return (inputs: errors.isEmpty ? EstimateInputs(a!, c!, term) : null, errors: errors);
}

class EstimateItem {
  const EstimateItem({
    required this.id,
    required this.age,
    required this.coverageAmount,
    required this.termYears,
    required this.monthlyPremium,
    required this.status,
    this.reviewNote,
  });

  factory EstimateItem.fromJson(Map<String, Object?> j) => EstimateItem(
        id: j['id'] as String,
        age: j['age'] as int,
        coverageAmount: (j['coverageAmount'] as num).toInt(),
        termYears: j['termYears'] as int,
        monthlyPremium: j['monthlyPremium'] as String,
        status: j['status'] as String,
        reviewNote: j['reviewNote'] as String?,
      );

  final String id;
  final int age;
  final int coverageAmount;
  final int termYears;
  final String monthlyPremium;
  final String status;
  final String? reviewNote;

  bool get editable => status == 'Draft' || status == 'ChangesRequested';
}

/// A rejected save: the message and any field messages from the server.
class EstimateError implements Exception {
  const EstimateError(this.message, [this.fields = const {}]);
  final String message;
  final Map<String, String> fields;
}

abstract interface class EstimateApi {
  Future<List<EstimateItem>> list();
  Future<EstimateItem> create(EstimateInputs i);
  Future<EstimateItem> update(String id, EstimateInputs i);
  Future<EstimateItem> duplicate(String id);
  Future<EstimateItem> send(String id);

  /// The Admin's current rate for the live premium; null when it can't be read.
  Future<PremiumRate?> rate();
}

class HttpEstimateApi implements EstimateApi {
  HttpEstimateApi(this.core);
  final CoreApi core;

  Future<EstimateItem> _one(Future<Response<Map<String, Object?>>> Function(Dio dio, Options o) call) => core.run((dio, o) async {
        try {
          return EstimateItem.fromJson((await call(dio, o)).data!);
        } on DioException catch (e) {
          final err = (e.response?.data is Map) ? (e.response!.data as Map)['error'] : null;
          if (err is Map && e.response?.statusCode != 401) {
            throw EstimateError(err['message'] as String? ?? 'Something went wrong', {
              for (final f in ((err['fields'] as Map?) ?? {}).entries) '${f.key}': '${f.value}',
            });
          }
          rethrow;
        }
      });

  @override
  Future<List<EstimateItem>> list() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/estimates', queryParameters: {'limit': 50}, options: o);
        return [for (final j in res.data!['items'] as List) EstimateItem.fromJson(j as Map<String, Object?>)];
      });

  @override
  Future<EstimateItem> create(EstimateInputs i) => _one((dio, o) => dio.post('/estimates', data: i.toJson(), options: o));

  @override
  Future<EstimateItem> update(String id, EstimateInputs i) => _one((dio, o) => dio.patch('/estimates/$id', data: i.toJson(), options: o));

  @override
  Future<EstimateItem> duplicate(String id) => _one((dio, o) => dio.post('/estimates/$id/duplicate', options: o));

  @override
  Future<EstimateItem> send(String id) => _one((dio, o) => dio.post('/estimates/$id/send', options: o));

  @override
  Future<PremiumRate?> rate() async {
    try {
      return await core.run((dio, o) async => PremiumRate.fromJson((await dio.get<Object?>('/settings/estimate-rate', options: o)).data));
    } catch (_) {
      return null;
    }
  }
}
