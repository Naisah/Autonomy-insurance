import 'package:flutter/widgets.dart';

import '../features/auth/auth_api.dart';
import '../features/auth/sign_in_screen.dart';
import '../shared/session.dart';
import 'app_config.dart';
import '../shared/states.dart';

/// Where features plug into the shell. Each feature adds one line here.
class MobileRoutes {
  MobileRoutes._();

  static Map<String, WidgetBuilder> get routes => const {};

  /// The sign-in screen (T083 registers its screen here).
  static Widget Function(BuildContext, SessionController) signInBuilder =
      (context, session) => SignInScreen(session: session, api: HttpAuthApi(AppConfig.authBaseUrl));

  static Widget signIn(BuildContext context, SessionController session) => signInBuilder(context, session);

  /// Tab bodies by role and tab label. Unbuilt tabs show "coming soon".
  static final Map<String, WidgetBuilder> tabs = {};

  static Widget tab(BuildContext context, AppRole role, String label) {
    final builder = tabs['${role.name}/$label'];
    return builder != null ? builder(context) : StateView(title: 'Coming soon', message: '$label is built in a later phase.');
  }
}
