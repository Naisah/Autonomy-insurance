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
          case SessionStatus.unreachable:
            return Scaffold(
              body: StateView(
                title: "Can't reach Autonomy Insurance",
                message: 'Check your connection, then try again.',
                actionLabel: 'Try again',
                onAction: session.restore,
              ),
            );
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
            // The lock covers the whole navigator (LockCover), not only these tabs.
            return RoleTabs(user: user, tabs: tabs, onSignOut: session.signOut, session: session, lock: lock);
        }
      },
    );
  }
}

/// Covers everything the navigator shows while the app is locked: the tabs and any page opened
/// on top of them (a client chat, the policy, the Rewards sign-in). Used as MaterialApp.builder.
/// The tree keeps one shape, so the pages stay mounted and unlocking returns to the same screen.
class LockCover extends StatelessWidget {
  const LockCover({super.key, required this.session, required this.lock, required this.child});
  final SessionController session;
  final BiometricLock? lock;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final lock = this.lock;
    if (lock == null) return child;
    return ListenableBuilder(
      listenable: Listenable.merge([session, lock]),
      builder: (context, _) {
        final locked = lock.locked && session.status == SessionStatus.signedIn;
        return Stack(children: [
          ExcludeSemantics(excluding: locked, child: Offstage(offstage: locked, child: TickerMode(enabled: !locked, child: child))),
          if (locked)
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
    // The phone's back button on any tab but the first closed the app; it now goes to the first
    // tab, and closes the app only from there (the usual Android pattern).
    return PopScope(
      canPop: index == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => index = 0);
      },
      child: Scaffold(
      appBar: AppBar(
        title: Text(tab.label, style: AppText.titleLg),
        backgroundColor: AppColors.surface,
        actions: [
          // Agents have four tabs (spec 06); their Profile (fingerprint unlock, notifications) opens from here.
          if (widget.user.role == AppRole.agent)
            IconButton(
              key: const Key('agent-profile'),
              tooltip: 'Profile',
              icon: const Icon(Icons.person_outline),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                builder: (context) => Scaffold(
                  appBar: AppBar(title: Text('Profile', style: AppText.titleLg), backgroundColor: AppColors.surface),
                  body: MobileRoutes.agentProfile(context, TabContext(session: widget.session, goTo: _goTo, lock: widget.lock)),
                ),
              )),
            ),
          TextButton(onPressed: widget.onSignOut, child: const Text('Sign out')),
        ],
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
          // Keyed by tab: the agent's Clients and Chats tabs are the same screen type, so without a
          // key Chats reused the Clients screen as it was (its stats, its old list) instead of
          // loading its own.
          Expanded(
            child: KeyedSubtree(
              key: ValueKey(tab.label),
              child: MobileRoutes.tab(context, widget.user.role, tab.label, TabContext(session: widget.session, goTo: _goTo, lock: widget.lock)),
            ),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (i) => setState(() => index = i),
        destinations: [for (final t in widget.tabs) NavigationDestination(icon: Icon(t.icon), label: t.label)],
      ),
      ),
    );
  }
}
