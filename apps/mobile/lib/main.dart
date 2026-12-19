import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import 'app/app_config.dart';
import 'app/routes.dart';
import 'app/shell.dart';
import 'shared/secure_token_storage.dart';
import 'shared/session.dart';

void main() {
  final session = SessionController(storage: SecureTokenStorage(), gateway: HttpAuthGateway(AppConfig.authBaseUrl));
  runApp(AutonomyMobileApp(session: session));
  session.restore();
}

class AutonomyMobileApp extends StatelessWidget {
  const AutonomyMobileApp({super.key, required this.session});
  final SessionController session;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Autonomy Insurance',
      theme: autonomyTheme(),
      routes: MobileRoutes.routes,
      home: AppShell(session: session),
    );
  }
}
