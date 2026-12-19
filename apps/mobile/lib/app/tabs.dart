import 'package:flutter/material.dart';

import '../shared/session.dart';

class TabSpec {
  const TabSpec(this.label, this.icon);
  final String label;
  final IconData icon;
}

/// Bottom tabs per role (spec 06 section 2): Client and Agent only on mobile (S2).
const Map<AppRole, List<TabSpec>> roleTabs = {
  AppRole.client: [
    TabSpec('Home', Icons.home_outlined),
    TabSpec('Chat', Icons.chat_bubble_outline),
    TabSpec('Estimate', Icons.calculate_outlined),
    TabSpec('Claims', Icons.description_outlined),
    TabSpec('Profile', Icons.person_outline),
  ],
  AppRole.agent: [
    TabSpec('Clients', Icons.people_outline),
    TabSpec('Estimates', Icons.calculate_outlined),
    TabSpec('Chats', Icons.chat_bubble_outline),
    TabSpec('Claims', Icons.description_outlined),
  ],
};
