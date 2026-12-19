import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import 'features/auth/pkce.dart';
import 'features/auth/rewards_session.dart';
import 'features/auth/sign_in_screen.dart';
import 'features/home/rewards_home_screen.dart';
import 'features/rewards_api.dart';
import 'features/status/rewards_status_screen.dart';

void main() {
  runApp(AutonomyRewardsApp(session: RewardsSessionController(HttpRewardsAuthApi())));
}

class AutonomyRewardsApp extends StatefulWidget {
  const AutonomyRewardsApp({super.key, this.session, this.api});
  final RewardsSessionController? session;
  final RewardsApi? api;

  @override
  State<AutonomyRewardsApp> createState() => _AutonomyRewardsAppState();
}

class _AutonomyRewardsAppState extends State<AutonomyRewardsApp> with WidgetsBindingObserver {
  int _tab = 0;
  late final RewardsSessionController _session = widget.session ?? RewardsSessionController(HttpRewardsAuthApi());
  late final RewardsApi _api = widget.api ?? HttpRewardsApi(_session);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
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
      title: 'Autonomy Rewards',
      theme: autonomyTheme(),
      home: ListenableBuilder(
        listenable: _session,
        builder: (context, _) {
          switch (_session.state) {
            case RewardsAuthState.signedOut:
              return RewardsSignInScreen(
                session: _session,
                onStartSso: () => _openSsoDialog(context),
              );
            case RewardsAuthState.nonClient:
              return ClientOnlyScreen(onBack: _session.signOutLocally);
            case RewardsAuthState.signedIn:
              return Scaffold(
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
              );
          }
        },
      ),
    );
  }

  Future<void> _openSsoDialog(BuildContext context) async {
    final codeCtrl = TextEditingController();
    final verifier = generateCodeVerifier();
    final challenge = codeChallengeS256(verifier);
    final code = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('SSO Sign-In'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('PKCE Challenge: ${challenge.substring(0, 12)}…', style: AppText.bodySm),
            const SizedBox(height: AppSpacing.gutterSm),
            TextField(controller: codeCtrl, decoration: const InputDecoration(labelText: 'SSO authorization code')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(codeCtrl.text.trim()), child: const Text('Continue')),
        ],
      ),
    );
    codeCtrl.dispose();
    if (code != null && code.isNotEmpty) {
      await _session.completeSso(code: code, codeVerifier: verifier);
    }
  }
}
