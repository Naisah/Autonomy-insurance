import 'package:flutter/material.dart';

import 'app/routes.dart';

void main() {
  runApp(const AutonomyRewardsApp());
}

class AutonomyRewardsApp extends StatelessWidget {
  const AutonomyRewardsApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Autonomy Rewards',
      routes: RewardsRoutes.routes,
      home: const RewardsPlaceholderHomeScreen(),
    );
  }
}

class RewardsPlaceholderHomeScreen extends StatelessWidget {
  const RewardsPlaceholderHomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Autonomy Rewards'),
            SizedBox(height: 8),
            Text('Simulated for this course demo'),
          ],
        ),
      ),
    );
  }
}
