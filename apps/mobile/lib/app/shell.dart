import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../features/biometric/biometric_lock.dart';
import '../shared/session.dart';
import '../shared/states.dart';
import 'routes.dart';
import 'tabs.dart';

/// Root of the signed-in app (T081): picks sign-in, the expired state, the web-only state for
/// Manager and Admin, or the role's tabs.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.session, this.lock});
  final SessionController session;
  final BiometricLock? lock;

  @override
  Widget build(BuildContext context) {
    final lock = this.lock;
    return ListenableBuilder(
      listenable: lock == null ? session : Listenable.merge([session, lock]),
      builder: (context, _) {
        switch (session.status) {
          case SessionStatus.loading:
            return const Scaffold(body: Center(child: CircularProgressIndicator()));
          case SessionStatus.signedOut:
            return MobileRoutes.signIn(context, session);
          case SessionStatus.expired:
            return Scaffold(body: SessionExpiredView(onSignIn: session.signOut));
          case SessionStatus.signedIn:
            final user = session.user!;
            final tabs = roleTabs[user.role];
            if (tabs == null) {
              return Scaffold(
                body: ForbiddenView(
                  message: 'Manager and Admin accounts use the web app.',
                  actionLabel: 'Sign out',
                  onAction: session.signOut,
                ),
              );
            }
            final app = RoleTabs(user: user, tabs: tabs, onSignOut: session.signOut, session: session, lock: lock);
            if (lock == null || !lock.locked) return app;
            // The tabs stay mounted under the lock, so unlocking returns to the same screen.
            return Stack(children: [
              ExcludeSemantics(child: Offstage(child: app)),
              BiometricGate(
                key: const Key('biometric-gate'),
                checker: _LockChecker(lock),
                hasValidSession: true,
                promptOnOpen: true,
                onUnlocked: lock.unlock,
                onPasswordFallback: session.signOut,
                child: const SizedBox.shrink(),
              ),
            ]);
        }
      },
    );
  }
}

/// Runs the check through the lock, so the system prompt does not re-lock the app.
class _LockChecker implements BiometricChecker {
  const _LockChecker(this.lock);
  final BiometricLock lock;
  @override
  Future<bool> isSupported() => lock.checker.isSupported();
  @override
  Future<bool> authenticate(String reason) => lock.authenticate(reason);
}

class RoleTabs extends StatefulWidget {
  const RoleTabs({super.key, required this.user, required this.tabs, required this.onSignOut, required this.session, this.lock});
  final SessionController session;
  final BiometricLock? lock;
  final SessionUser user;
  final List<TabSpec> tabs;
  final VoidCallback onSignOut;

  @override
  State<RoleTabs> createState() => _RoleTabsState();
}

class _RoleTabsState extends State<RoleTabs> {
  int index = 0;

  void _goTo(String label) {
    final i = widget.tabs.indexWhere((t) => t.label == label);
    if (i >= 0) setState(() => index = i);
  }

  @override
  Widget build(BuildContext context) {
    final tab = widget.tabs[index];
    return Scaffold(
      appBar: AppBar(
        title: Text(tab.label, style: AppText.titleLg),
        backgroundColor: AppColors.surface,
        actions: [TextButton(onPressed: widget.onSignOut, child: const Text('Sign out'))],
      ),
      body: Column(
        children: [
          if (widget.user.role == AppRole.client && widget.user.agentWaiting)
            Container(
              width: double.infinity,
              color: AppColors.secondaryContainer,
              padding: const EdgeInsets.all(AppSpacing.gutterSm),
              child: Text(
                "You're waiting for an agent. The AI assistant, estimates and browsing still work.",
                textAlign: TextAlign.center,
                style: AppText.bodySm.copyWith(color: AppColors.onSecondaryContainer),
              ),
            ),
          Expanded(child: MobileRoutes.tab(context, widget.user.role, tab.label, TabContext(session: widget.session, goTo: _goTo, lock: widget.lock))),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (i) => setState(() => index = i),
        destinations: [for (final t in widget.tabs) NavigationDestination(icon: Icon(t.icon), label: t.label)],
      ),
    );
  }
}
