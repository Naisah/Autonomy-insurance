import 'package:dio/dio.dart';

import '../app/app_config.dart';
import 'auth/rewards_session.dart';
import 'package:rewards/shared/slow_requests.dart';

/// Rewards API client and models (T102, T103).

class StepDay {
  const StepDay({
    required this.day,
    required this.steps,
    required this.points,
    required this.source,
    required this.locked,
  });

  factory StepDay.fromJson(Map<String, Object?> j) => StepDay(
        day: j['day'] as String,
        steps: (j['steps'] as num).toInt(),
        points: (j['points'] as num).toInt(),
        source: (j['source'] as String?) ?? 'Sensor',
        locked: (j['locked'] as bool?) ?? false,
      );

  final String day;
  final int steps;
  final int points;
  final String source;
  final bool locked;
}

class RewardSummary {
  const RewardSummary({
    required this.period,
    required this.points,
    required this.status,
    this.nextLevel,
    this.pointsToNextLevel,
    required this.todayPoints,
    required this.syncStatus,
    this.lastSyncedAt,
  });

  factory RewardSummary.fromJson(Map<String, Object?> j) => RewardSummary(
        period: j['period'] as String,
        points: (j['points'] as num).toInt(),
        status: j['status'] as String,
        nextLevel: j['nextLevel'] as String?,
        pointsToNextLevel: (j['pointsToNextLevel'] as num?)?.toInt(),
        todayPoints: (j['todayPoints'] as num).toInt(),
        syncStatus: j['syncStatus'] as String,
        lastSyncedAt: j['lastSyncedAt'] as String?,
      );

  final String period;
  final int points;
  final String status;
  final String? nextLevel;
  final int? pointsToNextLevel;
  final int todayPoints;
  final String syncStatus;
  final String? lastSyncedAt;
}

class RewardEffect {
  const RewardEffect({
    required this.rewardStatus,
    required this.extensionDays,
    required this.payoutDelayDays,
    required this.applyEffects,
    required this.rewardNote,
  });

  factory RewardEffect.fromJson(Map<String, Object?> j) => RewardEffect(
        rewardStatus: j['rewardStatus'] as String,
        extensionDays: (j['extensionDays'] as num).toInt(),
        payoutDelayDays: (j['payoutDelayDays'] as num).toInt(),
        applyEffects: (j['applyEffects'] as bool?) ?? true,
        rewardNote: j['rewardNote'] as String,
      );

  final String rewardStatus;
  final int extensionDays;
  final int payoutDelayDays;
  final bool applyEffects;
  final String rewardNote;
}

class LockedDayException implements Exception {
  const LockedDayException([this.message = 'This day is locked after midnight.']);
  final String message;
}

abstract interface class RewardsApi {
  Future<StepDay> today();
  /// Saves [steps] for [day] (YYYY-MM-DD), the day the screen shows. Without [day] the server
  /// uses its own today. Passing it matters after midnight: a screen still showing yesterday
  /// gets [LockedDayException] instead of putting yesterday's count on the new day.
  Future<StepDay> recordSteps(int steps, {String source = 'Sensor', String? day});
  /// Every day from [from] to [to] (YYYY-MM-DD), oldest first, for the weekly bars.
  Future<List<StepDay>> stepDays({required String from, required String to});
  Future<RewardSummary> summary();
  Future<RewardEffect> effect();
  Future<RewardSummary> sampleSteps({String targetLevel = 'Gold'});
  Future<RewardSummary> closePeriod();
}

class HttpRewardsApi implements RewardsApi {
  HttpRewardsApi(this.session, {Dio? dio})
      : dio = dio ??
            watchSlow(Dio(BaseOptions(
              baseUrl: AppConfig.rewardsApiBaseUrl,
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 70),
            )));

  final RewardsSessionController session;
  final Dio dio;

  Future<T> _run<T>(Future<T> Function(String token) fn) => session.authorized((token) async {
        try {
          return await fn(token);
        } on DioException catch (e) {
          if (e.response?.statusCode == 401) throw const RewardsUnauthorized();
          if (e.response?.statusCode == 409) throw const LockedDayException();
          rethrow;
        }
      });

  @override
  Future<StepDay> today() => _run((t) async {
        final res = await dio.get<Map<String, Object?>>('/rewards/today', options: Options(headers: {'authorization': 'Bearer $t'}));
        return StepDay.fromJson(res.data!);
      });

  @override
  Future<StepDay> recordSteps(int steps, {String source = 'Sensor', String? day}) => _run((t) async {
        final res = await dio.put<Map<String, Object?>>(
          day == null ? '/rewards/steps' : '/rewards/steps/$day',
          data: {'steps': steps, 'source': source},
          options: Options(headers: {'authorization': 'Bearer $t'}),
        );
        return StepDay.fromJson(res.data!);
      });

  @override
  Future<List<StepDay>> stepDays({required String from, required String to}) => _run((t) async {
        final res = await dio.get<Map<String, Object?>>(
          '/rewards/steps',
          queryParameters: {'from': from, 'to': to},
          options: Options(headers: {'authorization': 'Bearer $t'}),
        );
        return (res.data!['items'] as List<Object?>).map((e) => StepDay.fromJson(e! as Map<String, Object?>)).toList();
      });

  @override
  Future<RewardSummary> summary() => _run((t) async {
        final res = await dio.get<Map<String, Object?>>('/rewards/summary', options: Options(headers: {'authorization': 'Bearer $t'}));
        return RewardSummary.fromJson(res.data!);
      });

  @override
  Future<RewardEffect> effect() => _run((t) async {
        final res = await dio.get<Map<String, Object?>>('/rewards/effect', options: Options(headers: {'authorization': 'Bearer $t'}));
        return RewardEffect.fromJson(res.data!);
      });

  @override
  Future<RewardSummary> sampleSteps({String targetLevel = 'Gold'}) => _run((t) async {
        final res = await dio.post<Map<String, Object?>>(
          '/rewards/demo/sample-steps',
          data: {'targetLevel': targetLevel},
          options: Options(headers: {'authorization': 'Bearer $t'}),
        );
        return RewardSummary.fromJson(res.data!);
      });

  @override
  Future<RewardSummary> closePeriod() => _run((t) async {
        final res = await dio.post<Map<String, Object?>>(
          '/rewards/demo/close-period',
          options: Options(headers: {'authorization': 'Bearer $t'}),
        );
        return RewardSummary.fromJson(res.data!);
      });
}
