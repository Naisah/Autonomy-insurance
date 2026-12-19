import '../../shared/core_api.dart';

/// mobile/agent-estimates data (T090b): contract EstimateStaff as a plain model. No reward fields
/// exist on it (X9).

class StaffEstimate {
  const StaffEstimate({
    required this.id,
    required this.clientName,
    required this.age,
    required this.coverageAmount,
    required this.termYears,
    required this.monthlyPremium,
    required this.base,
    required this.ageAdjustment,
    required this.termAdjustment,
  });

  factory StaffEstimate.fromJson(Map<String, Object?> j) {
    final b = (j['breakdown'] as Map?) ?? const {};
    return StaffEstimate(
      id: j['id'] as String,
      clientName: (j['client'] as Map)['fullName'] as String,
      age: j['age'] as int,
      coverageAmount: (j['coverageAmount'] as num).toInt(),
      termYears: j['termYears'] as int,
      monthlyPremium: j['monthlyPremium'] as String,
      base: '${b['base'] ?? '0.00'}',
      ageAdjustment: '${b['ageAdjustment'] ?? '0.00'}',
      termAdjustment: '${b['termAdjustment'] ?? '0.00'}',
    );
  }

  final String id;
  final String clientName;
  final int age;
  final int coverageAmount;
  final int termYears;
  final String monthlyPremium;
  final String base;
  final String ageAdjustment;
  final String termAdjustment;
}

abstract interface class AgentEstimatesApi {
  Future<List<StaffEstimate>> pending();

  /// Returns the new (or, on a repeat, the same) policy number.
  Future<String> approve(String id);
  Future<void> requestChanges(String id, String note);
}

class HttpAgentEstimatesApi implements AgentEstimatesApi {
  HttpAgentEstimatesApi(this.core);
  final CoreApi core;

  @override
  Future<List<StaffEstimate>> pending() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/agent/estimates', queryParameters: {'status': 'Sent', 'limit': 100}, options: o);
        return [for (final j in res.data!['items'] as List) StaffEstimate.fromJson(j as Map<String, Object?>)];
      });

  @override
  Future<String> approve(String id) => core.run((dio, o) async {
        final res = await dio.post<Map<String, Object?>>('/agent/estimates/$id/approve', options: o);
        return (res.data!['policy'] as Map)['policyNumber'] as String;
      });

  @override
  Future<void> requestChanges(String id, String note) => core.run((dio, o) async {
        await dio.post<void>('/agent/estimates/$id/request-changes', data: {'note': note}, options: o);
      });
}
