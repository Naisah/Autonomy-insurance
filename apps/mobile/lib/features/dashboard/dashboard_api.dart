import 'package:dart_shared/api/dashboard/models/dashboard.dart';

import '../../shared/core_api.dart';

/// GET /dashboard, parsed with the generated dart_shared model.
///
/// The server sends `null` for empty optional fields (for example `rewardStatus`), and the
/// generated enum parsers throw on an explicit null, so top-level nulls are dropped first.
Future<Dashboard> fetchDashboard(CoreApi api) => api.run((dio, auth) async {
      final res = await dio.get<Map<String, Object?>>('/dashboard', options: auth);
      return parseDashboard(res.data!);
    });

Dashboard parseDashboard(Map<String, Object?> json) => Dashboard.fromJson({
      for (final e in json.entries)
        if (e.value != null) e.key: e.value,
    });
