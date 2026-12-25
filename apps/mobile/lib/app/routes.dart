import 'package:dart_shared/api/dashboard/models/dashboard.dart';
import 'package:dart_shared/links.dart';
import 'package:flutter/material.dart';

import '../features/agent-estimates/agent_estimates_api.dart';
import '../features/agent-estimates/agent_estimates_screen.dart';
import '../features/agent/agent_api.dart';
import '../features/agent/agent_chat_screen.dart';
import '../features/agent/agent_home_screen.dart';
import '../features/ai-chat/ai_api.dart';
import '../features/ai-chat/ai_chat_screen.dart';
import '../features/auth/auth_api.dart';
import '../features/biometric/biometric_lock.dart';
import '../features/auth/sign_in_screen.dart';
import '../features/chat/chat_api.dart';
import '../features/chat/client_chat_screen.dart';
import '../features/claims/agent_claims_screen.dart';
import '../features/claims/claims_api.dart';
import '../features/claims/claims_screen.dart';
import '../features/dashboard/client_home_screen.dart';
import '../features/dashboard/dashboard_api.dart';
import '../features/estimate/estimate_api.dart';
import '../features/estimate/estimate_screen.dart';
import '../features/policy/policy_api.dart';
import '../features/policy/policy_screen.dart';
import '../features/profile/profile_screen.dart';
import '../shared/core_api.dart';
import '../shared/session.dart';
import 'app_config.dart';
import '../shared/states.dart';

/// What a tab body gets from the shell: the session (for API calls) and a way to switch tabs.
class TabContext {
  const TabContext({required this.session, required this.goTo, this.lock});
  final SessionController session;
  final void Function(String label) goTo;
  final BiometricLock? lock;
}

typedef TabBuilder = Widget Function(BuildContext context, TabContext tab);

/// Where features plug into the shell. Each feature adds one line here.
class MobileRoutes {
  /// Deep links (set by the app); tests leave it null and get the no-op channel.
  static Links? links;

  MobileRoutes._();

  static Map<String, WidgetBuilder> get routes => const {};

  /// The sign-in screen (T083 registers its screen here).
  static Widget Function(BuildContext, SessionController) signInBuilder =
      (context, session) => SignInScreen(session: session, api: HttpAuthApi(AppConfig.authBaseUrl));

  static Widget signIn(BuildContext context, SessionController session) => signInBuilder(context, session);

  /// Tab bodies by role and tab label. Unbuilt tabs show "coming soon".
  static final Map<String, TabBuilder> tabs = {
    'client/Home': (context, t) => ClientHomeScreen(
          load: () async => await fetchDashboard(CoreApi(t.session)) as ClientDashboard,
          onOpenChat: () => t.goTo('Chat'),
          onOpenPolicy: () => Navigator.of(context).push(MaterialPageRoute<void>(
                builder: (page) => Scaffold(
                  appBar: AppBar(title: const Text('Policy')),
                  body: PolicyScreen(
                    api: HttpPolicyApi(CoreApi(t.session)),
                    onChat: () {
                      Navigator.of(page).pop();
                      t.goTo('Chat');
                    },
                  ),
                ),
              )),
        ),
    'client/Chat': (context, t) => ClientChatTabs(
          agentChat: ClientChatScreen(
            user: t.session.user!,
            rest: HttpChatRest(CoreApi(t.session)),
            transport: () => SocketChatTransport(t.session),
          ),
          aiChat: AiChatScreen(api: HttpAiApi(CoreApi(t.session))),
        ),
    'client/Estimate': (context, t) => EstimateScreen(api: HttpEstimateApi(CoreApi(t.session)), waiting: t.session.user!.agentWaiting),
    'client/Claims': (context, t) => ClaimsScreen(api: HttpClaimsApi(CoreApi(t.session))),
    'client/Profile': (context, t) => ProfileScreen(
          api: HttpPreferencesApi(CoreApi(t.session)),
          name: t.session.user?.fullName,
          biometricEnabled: t.lock?.enabled ?? false,
          onBiometricChanged: t.lock?.setEnabled,
          // Opens the Rewards app, which starts SSO back through this app (spec 03 section 9.1).
          onOpenRewards: () async {
            final opened = await (links ?? ChannelLinks()).open(Uri.parse(rewardsStart));
            if (!opened && context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Install the Autonomy Rewards app to earn points from your steps.')),
              );
            }
          },
        ),
    'agent/Clients': (context, t) => _agentList(t, showStats: true),
    'agent/Estimates': (context, t) => AgentEstimatesScreen(api: HttpAgentEstimatesApi(CoreApi(t.session))),
    'agent/Chats': (context, t) => _agentList(t, showStats: false),
    'agent/Claims': (context, t) => AgentClaimsScreen(api: HttpAgentClaimsApi(CoreApi(t.session))),
  };

  /// The agent's Profile, opened from the top bar: the client Profile without Rewards.
  static Widget agentProfile(BuildContext context, TabContext t) => ProfileScreen(
        api: HttpPreferencesApi(CoreApi(t.session)),
        name: t.session.user?.fullName,
        biometricEnabled: t.lock?.enabled ?? false,
        onBiometricChanged: t.lock?.setEnabled,
      );

  static Widget _agentList(TabContext t, {required bool showStats, bool unreadOnly = false}) => AgentHomeScreen(
        api: HttpAgentApi(t.session),
        rest: HttpChatRest(CoreApi(t.session)),
        transport: () => SocketChatTransport(t.session),
        showStats: showStats,
        unreadOnly: unreadOnly,
        openChat: (context, row) => Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => AgentChatScreen(
                row: row,
                me: (id: t.session.user!.id, fullName: t.session.user!.fullName, role: 'Agent'),
                rest: HttpChatRest(CoreApi(t.session)),
                transport: () => SocketChatTransport(t.session),
              ),
            )),
      );

  static Widget tab(BuildContext context, AppRole role, String label, TabContext t) {
    final builder = tabs['${role.name}/$label'];
    return builder != null ? builder(context, t) : StateView(title: 'Coming soon', message: '$label is built in a later phase.');
  }
}
