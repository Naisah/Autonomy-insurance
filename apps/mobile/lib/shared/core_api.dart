import 'package:dio/dio.dart';

import '../app/app_config.dart';
import 'session.dart';

/// Calls core-api with the session's access token (T084). A 401 becomes [UnauthorizedException]
/// so [SessionController.authorized] refreshes once and retries once.
class CoreApi {
  CoreApi(this.session, {Dio? dio})
      : dio = dio ??
            Dio(BaseOptions(
              baseUrl: AppConfig.coreApiBaseUrl,
              // A server that never answers shows the error state instead of a spinner forever.
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 20),
            ));

  final SessionController session;
  final Dio dio;

  Future<T> run<T>(Future<T> Function(Dio dio, Options auth) call) => session.authorized((token) async {
        try {
          return await call(dio, Options(headers: {'authorization': 'Bearer $token'}));
        } on DioException catch (e) {
          if (e.response?.statusCode == 401) throw const UnauthorizedException();
          rethrow;
        }
      });
}
