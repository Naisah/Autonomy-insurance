import 'dart:async';

import 'package:dart_shared/links.dart';
import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import 'app/app_config.dart';
import 'app/routes.dart';
import 'app/shell.dart';
import 'features/sso/sso_authorizer.dart';
import 'shared/secure_token_storage.dart';
import 'shared/session.dart';

void main() {
  final session = SessionController(storage: SecureTokenStorage(), gateway: HttpAuthGateway(AppConfig.authBaseUrl));
  runApp(AutonomyMobileApp(session: session));
  session.restore();
}

class AutonomyMobileApp extends StatefulWidget {
  const AutonomyMobileApp({super.key, required this.session, this.links, this.ssoApi});
  final SessionController session;
  final Links? links;
  final SsoApi? ssoApi;

  @override
  State<AutonomyMobileApp> createState() => _AutonomyMobileAppState();
}

/// Also the SSO authorizer's entry (spec 03 section 9.1): a Rewards link
/// `autonomy://sso/authorize?challenge=...&redirect=autonomyrewards://sso/callback` opens the
/// confirm screen once the user is signed in, and the answer goes back to the Rewards app.
class _AutonomyMobileAppState extends State<AutonomyMobileApp> {
  final _navigator = GlobalKey<NavigatorState>();
  late final Links _links = widget.links ?? ChannelLinks();
  StreamSubscription<Uri>? _sub;
  SsoRequest? _pending;
  bool _showing = false;

  @override
  void initState() {
    super.initState();
    MobileRoutes.links = _links;
    _sub = _links.links.listen(_onLink);
    _links.initialLink().then((uri) {
      if (uri != null) _onLink(uri);
    });
    widget.session.addListener(_maybeShow);
  }

  @override
  void dispose() {
    _sub?.cancel();
    widget.session.removeListener(_maybeShow);
    super.dispose();
  }

  void _onLink(Uri uri) {
    final req = SsoRequest.parse(uri);
    if (req == null) return;
    _pending = req;
    _maybeShow();
  }

  void _maybeShow() {
    final req = _pending;
    final nav = _navigator.currentState;
    if (req == null || nav == null || _showing || widget.session.status != SessionStatus.signedIn) return;
    _pending = null;
    _showing = true;
    nav
        .push(MaterialPageRoute<void>(
          builder: (_) => SsoConfirmScreen(
            user: widget.session.user!,
            codeChallenge: req.challenge,
            api: widget.ssoApi ?? HttpSsoApi(widget.session),
            onAuthorized: (code) {
              nav.pop();
              _links.open(req.reply({'code': code}));
            },
            onCancel: () {
              nav.pop();
              _links.open(req.reply({'error': 'cancelled'}));
            },
            onClientOnly: () {
              nav.pop();
              _links.open(req.reply({'error': 'client_only'}));
            },
          ),
        ))
        .whenComplete(() => _showing = false);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: _navigator,
      title: 'Autonomy Insurance',
      theme: autonomyTheme(),
      routes: MobileRoutes.routes,
      home: AppShell(session: widget.session),
    );
  }
}
