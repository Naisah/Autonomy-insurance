import 'dart:async';

import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/session.dart';
import 'auth_api.dart';
import 'register_screen.dart';
import 'widgets.dart';

/// mobile/sign-in (spec 06 section 4): same checks as web login.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.session, required this.api});
  final SessionController session;
  final AuthApi api;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final email = TextEditingController();
  final password = TextEditingController();
  bool busy = false;
  AuthOutcome? failure;
  int secondsLeft = 0;
  Timer? timer;

  @override
  void dispose() {
    timer?.cancel();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  void startCountdown(int seconds) {
    timer?.cancel();
    setState(() => secondsLeft = seconds);
    timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return t.cancel();
      setState(() => secondsLeft -= 1);
      if (secondsLeft <= 0) t.cancel();
    });
  }

  Future<void> submit() async {
    if (busy || secondsLeft > 0) return;
    setState(() {
      busy = true;
      failure = null;
    });
    final outcome = await widget.api.login(email.text.trim(), password.text);
    if (!mounted) return;
    setState(() => busy = false);
    switch (outcome) {
      case AuthOk(:final tokens, :final user):
        await widget.session.signIn(tokens, user);
      case AuthBlocked(:final retryAfterSeconds):
        setState(() => failure = outcome);
        startCountdown(retryAfterSeconds);
      case AuthInvalid():
        setState(() => failure = const AuthBadCredentials());
      default:
        setState(() => failure = outcome);
    }
  }

  @override
  Widget build(BuildContext context) {
    final blocked = secondsLeft > 0;
    return AuthFrame(
      title: 'Sign in',
      lead: 'Welcome back. Check your policy, track claims, or message your agent anytime.',
      children: [
        if (failure is AuthBadCredentials) const FormAlert(title: 'Email or password is incorrect', text: 'Check both and try again.'),
        if (blocked)
          FormAlert(
            title: 'Too many failed attempts',
            text: 'For your security, sign-in is paused. Try again in ${formatCountdown(secondsLeft)}.',
          ),
        if (failure is AuthUnavailable) const FormAlert(title: 'Something went wrong', text: "We couldn't reach the server. Try again."),
        AuthField(label: 'Email', controller: email, keyboardType: TextInputType.emailAddress),
        AuthField(label: 'Password', controller: password, obscure: true),
        PrimaryButton(label: blocked ? 'Try again in ${formatCountdown(secondsLeft)}' : 'Sign in', busy: busy, onPressed: blocked ? null : submit),
        const SizedBox(height: AppSpacing.gutterMd),
        // Wrap, not Row: on a 360 dp phone the two do not fit on one line.
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('New to Autonomy Insurance?', style: AppText.bodyMd),
            TextButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => RegisterScreen(session: widget.session, api: widget.api)),
              ),
              child: const Text('Create account'),
            ),
          ],
        ),
      ],
    );
  }
}
