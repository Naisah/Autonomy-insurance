import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rewards/shared/slow_requests.dart';

void main() {
  testWidgets('the starting-up notice shows only while a request is slow', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: SlowServerNotice(child: Scaffold(body: Text('page')))));
    expect(find.byKey(const Key('slow-server-notice')), findsNothing);
    slowRequests.value = 1;
    await tester.pump();
    expect(find.textContaining('up to a minute'), findsOneWidget);
    expect(find.text('page'), findsOneWidget);
    slowRequests.value = 0;
    await tester.pump();
    expect(find.byKey(const Key('slow-server-notice')), findsNothing);
  });
}
