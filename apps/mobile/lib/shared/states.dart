import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

/// Full-screen state: title, text and an optional action (spec 06 section 2).
class StateView extends StatelessWidget {
  const StateView({super.key, required this.title, required this.message, this.actionLabel, this.onAction, this.code});

  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final String? code;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.pageMargin),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (code != null) Text(code!, style: AppText.monoMd.copyWith(color: AppColors.onSurfaceMuted)),
            Text(title, textAlign: TextAlign.center, style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
            const SizedBox(height: AppSpacing.gutterSm),
            Text(message, textAlign: TextAlign.center, style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted)),
            if (actionLabel != null) ...[
              const SizedBox(height: AppSpacing.gutterLg),
              FilledButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }
}

class SessionExpiredView extends StatelessWidget {
  const SessionExpiredView({super.key, required this.onSignIn});
  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) => StateView(
        title: 'Your session expired',
        message: 'For your security, sign in again to continue.',
        actionLabel: 'Sign in again',
        onAction: onSignIn,
      );
}

class ForbiddenView extends StatelessWidget {
  const ForbiddenView({super.key, this.message = 'This page belongs to another role.', this.actionLabel, this.onAction});
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => StateView(
        code: '403',
        title: "You don't have access to this page",
        message: message,
        actionLabel: actionLabel,
        onAction: onAction,
      );
}
