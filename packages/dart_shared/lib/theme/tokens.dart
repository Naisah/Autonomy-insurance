// Design tokens for the Flutter apps (T009). Same values as apps/web/src/theme/design-tokens.json;
// apps/web/src/theme/tokens.test.ts fails if the two drift apart. Do not add colors here
// that are not in the source list (AGENTS.md: no invented colors or fonts).

import 'package:flutter/material.dart';

class AppColors {
  AppColors._();
  static const Color mapuaRed = Color(0xFFD52B1E);
  static const Color deepRed = Color(0xFFA81F16);
  static const Color mapuaGold = Color(0xFFF2B705);
  static const Color charcoal = Color(0xFF4B4B4D);
  static const Color midGray = Color(0xFF8A8B8D);
  static const Color lightGray = Color(0xFFD9D9DA);
  static const Color warmWhite = Color(0xFFFAF7F2);
  static const Color pureWhite = Color(0xFFFFFFFF);
  static const Color primary = Color(0xFFD52B1E);
  static const Color onPrimary = Color(0xFFFFFFFF);
  static const Color primaryHover = Color(0xFFA81F16);
  static const Color primaryContainer = Color(0xFFFFEDEA);
  static const Color onPrimaryContainer = Color(0xFF410000);
  static const Color secondary = Color(0xFFF2B705);
  static const Color onSecondary = Color(0xFF251A00);
  static const Color secondaryContainer = Color(0xFFFFEFD4);
  static const Color onSecondaryContainer = Color(0xFF3F2E00);
  static const Color surface = Color(0xFFFAF7F2);
  static const Color onSurface = Color(0xFF4B4B4D);
  static const Color onSurfaceStrong = Color(0xFF1B1B1D);
  static const Color onSurfaceMuted = Color(0xFF5E5E60);
  static const Color surfaceCard = Color(0xFFFFFFFF);
  static const Color surfaceDark = Color(0xFF4B4B4D);
  static const Color onSurfaceDark = Color(0xFFFAF7F2);
  static const Color outline = Color(0xFFD9D9DA);
  static const Color success = Color(0xFF15803D);
  static const Color onSuccess = Color(0xFFFFFFFF);
  static const Color warning = Color(0xFFB45309);
  static const Color onWarning = Color(0xFFFFFFFF);
  static const Color error = Color(0xFFBA1A1A);
  static const Color onError = Color(0xFFFFFFFF);
}

class AppRadius {
  AppRadius._();
  static const double sm = 8;
  static const double base = 16;
  static const double md = 20;
  static const double lg = 24;
  static const double xl = 32;
  static const double full = 9999;
}

class AppSpacing {
  AppSpacing._();
  static const double gutterXs = 4;
  static const double gutterSm = 8;
  static const double gutterMd = 16;
  static const double gutterLg = 24;
  static const double gutterXl = 32;
  static const double section = 64;
  static const double sectionLg = 96;
  static const double pageMargin = 24;
}

class AppFonts {
  AppFonts._();
  static const String display = 'Hanken Grotesk';
  static const String headline = 'Hanken Grotesk';
  static const String title = 'DM Sans';
  static const String body = 'DM Sans';
  static const String label = 'DM Sans';
  static const String mono = 'DM Mono';
}

class AppMotion {
  AppMotion._();
  static const Duration stateChange = Duration(milliseconds: 150);
  static const Duration cardLift = Duration(milliseconds: 240);
  static const Duration surfaceEnter = Duration(milliseconds: 320);
  static const Duration surfaceExit = Duration(milliseconds: 180);
}

/// One text style per token: size, line height, letter spacing and weight from the source list.
class AppText {
  AppText._();
  static const TextStyle displayXl = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 84, height: 84/84, letterSpacing: -3.2, fontWeight: FontWeight.w800);
  static const TextStyle displayXlMobile = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 32, height: 36/32, letterSpacing: -1.0, fontWeight: FontWeight.w800);
  static const TextStyle displayLg = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 64, height: 68/64, letterSpacing: -2.4, fontWeight: FontWeight.w800);
  static const TextStyle displayLgMobile = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 30, height: 34/30, letterSpacing: -0.8, fontWeight: FontWeight.w800);
  static const TextStyle displayMd = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 48, height: 52/48, letterSpacing: -1.6, fontWeight: FontWeight.w800);
  static const TextStyle displayMdMobile = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 28, height: 32/28, letterSpacing: -0.6, fontWeight: FontWeight.w800);
  static const TextStyle headlineLg = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 36, height: 42/36, letterSpacing: -1.0, fontWeight: FontWeight.w700);
  static const TextStyle headlineLgMobile = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 24, height: 28/24, letterSpacing: -0.5, fontWeight: FontWeight.w700);
  static const TextStyle headlineMd = TextStyle(fontFamily: 'Hanken Grotesk', fontSize: 24, height: 30/24, letterSpacing: -0.4, fontWeight: FontWeight.w700);
  static const TextStyle titleLg = TextStyle(fontFamily: 'DM Sans', fontSize: 20, height: 26/20, letterSpacing: -0.2, fontWeight: FontWeight.w700);
  static const TextStyle titleMd = TextStyle(fontFamily: 'DM Sans', fontSize: 16, height: 22/16, letterSpacing: 0.0, fontWeight: FontWeight.w700);
  static const TextStyle bodyLg = TextStyle(fontFamily: 'DM Sans', fontSize: 18, height: 28/18, letterSpacing: 0.0, fontWeight: FontWeight.w400);
  static const TextStyle bodyMd = TextStyle(fontFamily: 'DM Sans', fontSize: 16, height: 24/16, letterSpacing: 0.0, fontWeight: FontWeight.w400);
  static const TextStyle bodySm = TextStyle(fontFamily: 'DM Sans', fontSize: 14, height: 20/14, letterSpacing: 0.0, fontWeight: FontWeight.w400);
  static const TextStyle labelLg = TextStyle(fontFamily: 'DM Sans', fontSize: 14, height: 20/14, letterSpacing: 0.1, fontWeight: FontWeight.w700);
  static const TextStyle labelSm = TextStyle(fontFamily: 'DM Sans', fontSize: 12, height: 16/12, letterSpacing: 0.4, fontWeight: FontWeight.w600);
  static const TextStyle monoMd = TextStyle(fontFamily: 'DM Mono', fontSize: 14, height: 20/14, letterSpacing: 0.0, fontWeight: FontWeight.w500);
}
