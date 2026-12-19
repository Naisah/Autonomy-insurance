import '../../shared/core_api.dart';

/// mobile/client-policy data (T087): contract PolicyClient and ScheduleItemClient as plain models.

class ScheduleItem {
  const ScheduleItem({
    required this.id,
    required this.sequence,
    required this.dueDate,
    required this.effectiveDueDate,
    required this.amount,
    required this.displayStatus,
    this.reasonLabel,
  });

  factory ScheduleItem.fromJson(Map<String, Object?> j) => ScheduleItem(
    id: j['id'] as String,
    sequence: j['sequence'] as int,
    dueDate: j['dueDate'] as String,
    effectiveDueDate: j['effectiveDueDate'] as String,
    amount: j['amount'] as String,
    displayStatus: j['displayStatus'] as String,
    reasonLabel: j['reasonLabel'] as String?,
  );

  final String id;
  final int sequence;
  final String dueDate;
  final String effectiveDueDate;
  final String amount;
  final String displayStatus; // Upcoming, Paid, Overdue
  final String? reasonLabel;
}

class Beneficiary {
  const Beneficiary(this.name, this.relationship, this.sharePercent);
  final String name;
  final String relationship;
  final int sharePercent;
}

class PolicyItem {
  const PolicyItem({
    required this.id,
    required this.policyNumber,
    required this.productName,
    required this.coverageAmount,
    required this.termYears,
    required this.monthlyPremium,
    required this.startDate,
    required this.status,
    this.agentName,
    this.beneficiaries = const [],
    this.nextPayment,
    this.rewardNote,
  });

  factory PolicyItem.fromJson(Map<String, Object?> j) => PolicyItem(
    id: j['id'] as String,
    policyNumber: j['policyNumber'] as String,
    productName: j['productName'] as String,
    coverageAmount: j['coverageAmount'] as String,
    termYears: j['termYears'] as int,
    monthlyPremium: j['monthlyPremium'] as String,
    startDate: j['startDate'] as String,
    status: j['status'] as String,
    agentName: (j['agent'] as Map?)?['fullName'] as String?,
    beneficiaries: [
      for (final b in (j['beneficiaries'] as List?) ?? const [])
        Beneficiary((b as Map)['name'] as String, b['relationship'] as String, b['sharePercent'] as int),
    ],
    nextPayment: j['nextPayment'] == null ? null : ScheduleItem.fromJson(j['nextPayment'] as Map<String, Object?>),
    rewardNote: j['rewardNote'] as String?,
  );

  final String id;
  final String policyNumber;
  final String productName;
  final String coverageAmount;
  final int termYears;
  final String monthlyPremium;
  final String startDate;
  final String status;
  final String? agentName;
  final List<Beneficiary> beneficiaries;
  final ScheduleItem? nextPayment;
  final String? rewardNote;
}

abstract interface class PolicyApi {
  Future<List<PolicyItem>> list();
  Future<({List<ScheduleItem> items, int total})> schedule(String policyId);
  Future<void> pay(String policyId, String itemId);
}

class HttpPolicyApi implements PolicyApi {
  HttpPolicyApi(this.core);
  final CoreApi core;

  @override
  Future<List<PolicyItem>> list() => core.run((dio, o) async {
    final res = await dio.get<Map<String, Object?>>('/policies', options: o);
    return [for (final j in res.data!['items'] as List) PolicyItem.fromJson(j as Map<String, Object?>)];
  });

  @override
  Future<({List<ScheduleItem> items, int total})> schedule(String policyId) => core.run((dio, o) async {
    final res = await dio.get<Map<String, Object?>>('/policies/$policyId/schedule', queryParameters: {'limit': 24}, options: o);
    return (
      items: [for (final j in res.data!['items'] as List) ScheduleItem.fromJson(j as Map<String, Object?>)],
      total: res.data!['total'] as int,
    );
  });

  @override
  Future<void> pay(String policyId, String itemId) => core.run((dio, o) async {
    await dio.post<void>('/policies/$policyId/schedule/$itemId/pay', options: o);
  });
}
