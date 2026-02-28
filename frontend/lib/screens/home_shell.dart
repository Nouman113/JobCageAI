import 'package:flutter/material.dart';
import 'jobs_feed_page.dart';
import 'applications_page.dart';
import 'tailor_resume_page.dart';
import 'admin_page.dart';
import 'settings_page.dart';
import 'analytics_page.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0; // Default to Feed
  String? _token;
  String _variantKey = '';

  @override
  Widget build(BuildContext context) {
    final pages = [
      JobsFeedPage(token: _token, variantKey: _variantKey),
      ApplicationsPage(token: _token),
      AnalyticsPage(token: _token),
      TailorResumePage(token: _token, variantKey: _variantKey),
      AdminPage(token: _token),
      SettingsPage(
        token: _token,
        onLogin: (t) => setState(() => _token = t),
        onLogout: () => setState(() => _token = null),
        onVariantChanged: (k) => setState(() => _variantKey = k),
        currentVariant: _variantKey,
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('JobCageAI'),
        actions: [
          if (_token != null)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: Chip(
                avatar: const Icon(Icons.verified_user, size: 18),
                label: const Text('Logged in'),
              ),
            ),
        ],
      ),
      body: pages[_index],
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.work_outline), label: 'Feed'),
          NavigationDestination(icon: Icon(Icons.list_alt), label: 'Tracker'),
          NavigationDestination(icon: Icon(Icons.analytics_outlined), label: 'Analytics'),
          NavigationDestination(icon: Icon(Icons.description_outlined), label: 'Tailor'),
          NavigationDestination(icon: Icon(Icons.admin_panel_settings_outlined), label: 'Admin'),
          NavigationDestination(icon: Icon(Icons.settings), label: 'Settings'),
        ],
        onDestinationSelected: (i) => setState(() => _index = i),
      ),
    );
  }
}
