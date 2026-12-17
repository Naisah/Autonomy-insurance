// T009: the token sample renders with the shared theme.
import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('TokenSampleCard renders with autonomyTheme', (tester) async {
    await tester.pumpWidget(MaterialApp(theme: autonomyTheme(), home: const Scaffold(body: TokenSampleCard())));
    expect(find.text('Autonomy Insurance'), findsOneWidget);
    expect(find.text('Continue'), findsOneWidget);
    final theme = Theme.of(tester.element(find.byType(TokenSampleCard)));
    expect(theme.colorScheme.primary, AppColors.primary);
    expect(theme.scaffoldBackgroundColor, const Color(0xFFFAF7F2));
  });
}
