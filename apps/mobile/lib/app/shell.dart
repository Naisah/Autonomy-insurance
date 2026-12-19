import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../shared/session.dart';
import '../shared/states.dart';
import 'routes.dart';
import 'tabs.dart';

/// Root of the signed-in app (T081): picks sign-in, the expired state, the web-only state for
/// Manager and Admin, or the role's tabs.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.session});
  final SessionController session;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: session,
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
            return RoleTabs(user: user, tabs: tabs, onSignOut: session.signOut, session: session);
        }
      },
    );
  }
}

class RoleTabs extends StatefulWidget {
  const RoleTabs({super.key, required this.user, required this.tabs, required this.onSignOut, required this.session});
  final SessionController session;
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
          Expanded(child: MobileRoutes.tab(context, widget.user.role, tab.label, TabContext(session: widget.session, goTo: _goTo))),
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
