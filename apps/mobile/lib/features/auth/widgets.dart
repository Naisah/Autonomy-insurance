import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

/// Spec 02 A1, same rule and wording as services/auth.
const passwordHint = 'Use at least 8 characters with a letter and a number';
bool isStrongPassword(String pw) =>
    pw.length >= 8 && pw.length <= 128 && RegExp('[A-Za-z]').hasMatch(pw) && RegExp('[0-9]').hasMatch(pw);

String formatCountdown(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

/// Frame of the mobile sign-in and register screens (design/stitch/mobile/sign-in.html, register.html).
class AuthFrame extends StatelessWidget {
  const AuthFrame({super.key, required this.title, required this.lead, required this.children});
  final String title;
  final String lead;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.pageMargin),
          children: [
            Text('Autonomy Insurance', style: AppText.titleLg.copyWith(color: AppColors.primary)),
            const SizedBox(height: AppSpacing.gutterXl),
            Text(title, style: AppText.headlineLgMobile.copyWith(color: AppColors.onSurfaceStrong)),
            const SizedBox(height: AppSpacing.gutterSm),
            Text(lead, style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted)),
            const SizedBox(height: AppSpacing.gutterLg),
            ...children,
            const SizedBox(height: AppSpacing.gutterXl),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Icon(Icons.devices_outlined, size: 18, color: AppColors.onSurfaceMuted),
                const SizedBox(width: AppSpacing.gutterXs),
                // Flexible so it wraps on a narrow phone or with large text, instead of overflowing.
                Flexible(child: Text('One account works on web and mobile.', style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted))),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class AuthField extends StatefulWidget {
  const AuthField({super.key, required this.label, required this.controller, this.error, this.hint, this.obscure = false, this.keyboardType});
  final String label;
  final TextEditingController controller;
  final String? error;
  final String? hint;
  final bool obscure;
  final TextInputType? keyboardType;

  @override
  State<AuthField> createState() => _AuthFieldState();
}

class _AuthFieldState extends State<AuthField> {
  bool reveal = false;

  @override
  Widget build(BuildContext context) {
    final border = OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.full));
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.gutterMd),
      child: TextField(
        controller: widget.controller,
        obscureText: widget.obscure && !reveal,
        keyboardType: widget.keyboardType,
        decoration: InputDecoration(
          labelText: widget.label,
          errorText: widget.error,
          helperText: widget.error == null ? widget.hint : null,
          border: border,
          filled: true,
          fillColor: AppColors.surfaceCard,
          suffixIcon: widget.obscure
              ? IconButton(
                  tooltip: reveal ? 'Hide password' : 'Show password',
                  icon: Icon(reveal ? Icons.visibility_off_outlined : Icons.visibility_outlined),
                  onPressed: () => setState(() => reveal = !reveal),
                )
              : null,
        ),
      ),
    );
  }
}

class FormAlert extends StatelessWidget {
  const FormAlert({super.key, required this.title, this.text});
  final String title;
  final String? text;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      liveRegion: true,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.gutterMd),
        padding: const EdgeInsets.all(AppSpacing.gutterMd),
        decoration: BoxDecoration(
          color: AppColors.primaryContainer,
          border: Border.all(color: AppColors.error),
          borderRadius: BorderRadius.circular(AppRadius.lg),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: AppText.titleMd.copyWith(color: AppColors.onPrimaryContainer)),
            if (text != null) Text(text!, style: AppText.bodySm.copyWith(color: AppColors.onPrimaryContainer)),
          ],
        ),
      ),
    );
  }
}

class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, required this.busy, this.onPressed});
  final String label;
  final bool busy;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      height: 48,
      child: FilledButton(onPressed: busy ? null : onPressed, child: Text(busy ? 'Please wait…' : label)),
    );
  }
}
