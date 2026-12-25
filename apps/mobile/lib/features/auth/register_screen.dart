import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/session.dart';
import 'auth_api.dart';
import 'widgets.dart';

/// mobile/register (spec 06 section 4): strength hint, terms checkbox required.
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, required this.session, required this.api});
  final SessionController session;
  final AuthApi api;

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final name = TextEditingController();
  final email = TextEditingController();
  final password = TextEditingController();
  bool terms = false;
  bool busy = false;
  Map<String, String> errors = {};
  bool unavailable = false;

  @override
  void dispose() {
    name.dispose();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Map<String, String> validate() => {
        if (name.text.trim().length < 2) 'fullName': 'Enter your full name',
        if (!RegExp(r'^\S+@\S+\.\S+$').hasMatch(email.text.trim())) 'email': 'Enter a valid email address',
        if (!isStrongPassword(password.text)) 'password': passwordHint,
        if (!terms) 'acceptTerms': 'You must agree to the terms',
      };

  Future<void> submit() async {
    if (busy) return;
    final e = validate();
    setState(() {
      errors = e;
      unavailable = false;
    });
    if (e.isNotEmpty) return;
    setState(() => busy = true);
    final outcome = await widget.api.register(name.text.trim(), email.text.trim(), password.text);
    if (!mounted) return;
    setState(() => busy = false);
    switch (outcome) {
      case AuthOk(:final tokens, :final user):
        final navigator = Navigator.of(context);
        await widget.session.signIn(tokens, user);
        if (navigator.canPop()) navigator.pop();
      case AuthInvalid(:final fields):
        setState(() => errors = fields);
      default:
        setState(() => unavailable = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthFrame(
      title: 'Create account',
      lead: 'Get matched with a dedicated agent and manage your coverage in one place.',
      children: [
        if (unavailable) const FormAlert(title: 'Something went wrong', text: "We couldn't reach the server. Try again."),
        AuthField(label: 'Full name', controller: name, error: errors['fullName']),
        AuthField(label: 'Email', controller: email, error: errors['email'], keyboardType: TextInputType.emailAddress),
        AuthField(label: 'Password', controller: password, obscure: true, error: errors['password'], hint: passwordHint),
        CheckboxListTile(
          value: terms,
          onChanged: (v) => setState(() => terms = v ?? false),
          controlAffinity: ListTileControlAffinity.leading,
          contentPadding: EdgeInsets.zero,
          title: Text('I agree to the Terms of Service and Privacy Policy.', style: AppText.bodySm),
          subtitle: errors['acceptTerms'] == null
              ? null
              : Text(errors['acceptTerms']!, style: AppText.bodySm.copyWith(color: AppColors.error)),
        ),
        const SizedBox(height: AppSpacing.gutterSm),
        PrimaryButton(label: 'Create account', busy: busy, onPressed: submit),
        // Wrap, not Row: with large system text the two pieces no longer fit on one line.
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('Already have an account?', style: AppText.bodyMd),
            TextButton(onPressed: () => Navigator.of(context).maybePop(), child: const Text('Sign in')),
          ],
        ),
      ],
    );
  }
}
