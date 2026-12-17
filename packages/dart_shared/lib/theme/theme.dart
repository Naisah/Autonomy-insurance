// Material theme for apps/mobile and apps/rewards built only from tokens.dart (T009).
// Fonts: Hanken Grotesk, DM Sans and DM Mono must be bundled by each app (pubspec fonts).

import 'package:flutter/material.dart';

import 'tokens.dart';

export 'tokens.dart';

ThemeData autonomyTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: AppColors.primary,
    onPrimary: AppColors.onPrimary,
    primaryContainer: AppColors.primaryContainer,
    onPrimaryContainer: AppColors.onPrimaryContainer,
    secondary: AppColors.secondary,
    onSecondary: AppColors.onSecondary,
    secondaryContainer: AppColors.secondaryContainer,
    onSecondaryContainer: AppColors.onSecondaryContainer,
    error: AppColors.error,
    onError: AppColors.onError,
    surface: AppColors.surface,
    onSurface: AppColors.onSurface,
    outline: AppColors.outline,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.surface,
    fontFamily: AppFonts.body,
    textTheme: const TextTheme(
      displayLarge: AppText.displayLg,
      displayMedium: AppText.displayMd,
      headlineLarge: AppText.headlineLg,
      headlineMedium: AppText.headlineMd,
      titleLarge: AppText.titleLg,
      titleMedium: AppText.titleMd,
      bodyLarge: AppText.bodyLg,
      bodyMedium: AppText.bodyMd,
      bodySmall: AppText.bodySm,
      labelLarge: AppText.labelLg,
      labelSmall: AppText.labelSm,
    ),
    cardTheme: const CardThemeData(
      color: AppColors.surfaceCard,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.all(Radius.circular(AppRadius.base)),
        side: BorderSide(color: AppColors.outline),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: AppColors.onPrimary,
        textStyle: AppText.labelLg,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(AppRadius.full))),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterLg, vertical: AppSpacing.gutterMd),
      ),
    ),
  );
}

/// Sample component using tokens only: a card with a headline, body text and a primary button.
class TokenSampleCard extends StatelessWidget {
  const TokenSampleCard({super.key, this.onPressed});

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.gutterLg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Autonomy Insurance', style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
            const SizedBox(height: AppSpacing.gutterSm),
            Text('Design tokens sample', style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted)),
            const SizedBox(height: AppSpacing.gutterMd),
            FilledButton(onPressed: onPressed, child: const Text('Continue')),
          ],
        ),
      ),
    );
  }
}
