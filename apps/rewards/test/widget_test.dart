import 'package:flutter_test/flutter_test.dart';
import 'package:rewards/app/app_config.dart';
import 'package:rewards/app/routes.dart';
import 'package:rewards/main.dart';

void main() {
  testWidgets('rewards app launches with placeholder home screen', (tester) async {
    await tester.pumpWidget(const AutonomyRewardsApp());

    expect(find.text('Autonomy Rewards'), findsOneWidget);
    expect(find.text('Simulated for this course demo'), findsOneWidget);
  });

  test('app config defaults to Android emulator loopback URLs', () {
    expect(AppConfig.authBaseUrl, 'http://10.0.2.2:4001');
    expect(AppConfig.rewardsApiBaseUrl, 'http://10.0.2.2:4003');
  });

  test('route table is initialized empty in the scaffold', () {
    expect(RewardsRoutes.routes, isEmpty);
  });
}
