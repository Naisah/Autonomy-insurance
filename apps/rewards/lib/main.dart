import 'dart:async';

import 'package:dart_shared/links.dart';
import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import 'features/auth/pkce.dart';
import 'features/auth/rewards_session.dart';
import 'features/auth/sign_in_screen.dart';
import 'features/home/rewards_home_screen.dart';
import 'features/rewards_api.dart';
import 'features/status/rewards_status_screen.dart';
import 'package:rewards/shared/slow_requests.dart';

void main() {
  runApp(AutonomyRewardsApp(session: RewardsSessionController(HttpRewardsAuthApi())));
}

class AutonomyRewardsApp extends StatefulWidget {
  const AutonomyRewardsApp({super.key, this.session, this.api, this.links});
  final RewardsSessionController? session;
  final RewardsApi? api;
  final Links? links;

  @override
  State<AutonomyRewardsApp> createState() => _AutonomyRewardsAppState();
}

class _AutonomyRewardsAppState extends State<AutonomyRewardsApp> with WidgetsBindingObserver {
  int _tab = 0;
  late final RewardsSessionController _session = widget.session ?? RewardsSessionController(HttpRewardsAuthApi());
  late final RewardsApi _api = widget.api ?? HttpRewardsApi(_session);
  late final Links _links = widget.links ?? ChannelLinks();
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  StreamSubscription<Uri>? _linkSub;
  String? _verifier; // PKCE verifier of the sign-in in progress
  bool _ssoBusy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _linkSub = _links.links.listen(_onLink);
    _links.initialLink().then((uri) {
      if (uri != null) _onLink(uri);
    });
  }

  @override
  void dispose() {
    _linkSub?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _say(String text) => _messenger.currentState?.showSnackBar(SnackBar(content: Text(text)));

  /// Step 1 of SSO (spec 03 section 9.1): make a PKCE pair and ask the main app to authorize it.
  Future<void> _startSso() async {
    final verifier = generateCodeVerifier();
    _verifier = verifier;
    final uri = Uri.parse(mainAuthorize).replace(queryParameters: {
      'challenge': codeChallengeS256(verifier),
      'redirect': rewardsCallback,
    });
    if (!await _links.open(uri)) {
      _verifier = null;
      _say('Open the Autonomy Insurance app and sign in first, or sign in here with your email and password.');
    }
  }

  /// Links from the main app: `sso/start` begins sign-in, `sso/callback` brings the code back.
  Future<void> _onLink(Uri uri) async {
    if (isLink(uri, rewardsStart)) {
      if (_session.state != RewardsAuthState.signedIn) await _startSso();
      return;
    }
    if (!isLink(uri, rewardsCallback)) return;
    final params = uri.queryParameters;
    if (params['error'] == 'client_only') {
      _verifier = null;
      _session.showClientOnly();
      return;
    }
    if (params['error'] != null) {
      _verifier = null;
      _say('Sign-in was cancelled.');
      return;
    }
    final code = params['code'];
    final verifier = _verifier;
    if (code == null || code.isEmpty || verifier == null || _ssoBusy) {
      if (!_ssoBusy) _say('That sign-in link has expired. Tap "Sign in with Autonomy Insurance" again.');
      return;
    }
    _ssoBusy = true;
    try {
      await _session.completeSso(code: code, codeVerifier: verifier);
    } catch (_) {
      _say('Could not sign in with Autonomy Insurance. Please try again.');
    } finally {
      _verifier = null;
      _ssoBusy = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _session.checkOnResume();
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      scaffoldMessengerKey: _messenger,
      title: 'Autonomy Rewards',
      builder: (context, child) => SlowServerNotice(child: child ?? const SizedBox.shrink()),
      theme: autonomyTheme(),
      home: ListenableBuilder(
        listenable: _session,
        builder: (context, _) {
          switch (_session.state) {
            case RewardsAuthState.signedOut:
              return RewardsSignInScreen(
                session: _session,
                onStartSso: _startSso,
              );
            case RewardsAuthState.nonClient:
              return ClientOnlyScreen(onBack: _session.signOutLocally);
            case RewardsAuthState.signedIn:
              // Back on the Status tab closed the app; it now goes to Home first.
              return PopScope(
                canPop: _tab == 0,
                onPopInvokedWithResult: (didPop, _) {
                  if (!didPop) setState(() => _tab = 0);
                },
                child: Scaffold(
                appBar: AppBar(
                  title: const Text('Autonomy Rewards'),
                  actions: [
                    IconButton(
                      onPressed: _session.signOut,
                      icon: const Icon(Icons.logout),
                      tooltip: 'Sign out',
                    ),
                  ],
                ),
                body: _tab == 0 ? RewardsHomeScreen(api: _api) : RewardsStatusScreen(api: _api),
                bottomNavigationBar: NavigationBar(
                  selectedIndex: _tab,
                  onDestinationSelected: (i) => setState(() => _tab = i),
                  destinations: const [
                    NavigationDestination(icon: Icon(Icons.directions_walk), label: 'Home'),
                    NavigationDestination(icon: Icon(Icons.emoji_events_outlined), label: 'Status'),
                  ],
                ),
                ),
              );
          }
        },
      ),
    );
  }
}
