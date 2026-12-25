import 'package:dio/dio.dart';

import '../../app/app_config.dart';
import '../../shared/core_api.dart';
import '../../shared/session.dart';
import 'package:mobile/shared/slow_requests.dart';

/// The agent's counts from GET /dashboard (contract AgentDashboardStaff). No reward fields.
class AgentStats {
  const AgentStats({
    required this.available,
    required this.clientCount,
    required this.maxClients,
    required this.unreadConversations,
    required this.pendingEstimates,
    required this.openClaims,
  });

  factory AgentStats.fromJson(Map<String, Object?> j) => AgentStats(
        available: j['availability'] == 'Available',
        clientCount: j['clientCount'] as int,
        maxClients: j['maxClients'] as int,
        unreadConversations: j['unreadConversations'] as int,
        pendingEstimates: j['pendingEstimates'] as int,
        openClaims: j['openClaims'] as int,
      );

  final bool available;
  final int clientCount;
  final int maxClients;
  final int unreadConversations;
  final int pendingEstimates;
  final int openClaims;

  AgentStats withAvailable(bool v) => AgentStats(
        available: v,
        clientCount: clientCount,
        maxClients: maxClients,
        unreadConversations: unreadConversations,
        pendingEstimates: pendingEstimates,
        openClaims: openClaims,
      );
}

abstract interface class AgentApi {
  Future<AgentStats> stats();

  /// PUT /me/availability on services/auth.
  Future<void> setAvailable(bool available);
}

class HttpAgentApi implements AgentApi {
  HttpAgentApi(SessionController session)
      : core = CoreApi(session),
        auth = CoreApi(session, dio: watchSlow(Dio(BaseOptions(baseUrl: AppConfig.authBaseUrl, connectTimeout: const Duration(seconds: 10)))));
  final CoreApi core;
  final CoreApi auth;

  @override
  Future<AgentStats> stats() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/dashboard', options: o);
        return AgentStats.fromJson(res.data!);
      });

  @override
  Future<void> setAvailable(bool available) => auth.run((dio, o) async {
        await dio.put<void>('/me/availability', options: o, data: {'availability': available ? 'Available' : 'Away'});
      });
}
