import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';
import '../widgets/app_toast.dart';

class AnalyticsPage extends StatefulWidget {
  final String? token;
  const AnalyticsPage({super.key, this.token});

  @override
  State<AnalyticsPage> createState() => _AnalyticsPageState();
}

class _AnalyticsPageState extends State<AnalyticsPage> with SingleTickerProviderStateMixin {
  bool _loading = false;
  Map<String, dynamic>? _funnelData;
  Map<String, dynamic>? _roiData;
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    if (widget.token != null) {
      _fetchData();
    }
  }

  @override
  void didUpdateWidget(AnalyticsPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.token != oldWidget.token && widget.token != null) {
      _fetchData();
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _fetchData() async {
    setState(() => _loading = true);
    try {
      final headers = {
        'Content-Type': 'application/json',
        if (widget.token != null) 'Authorization': 'Bearer ${widget.token}',
      };

      final funnelRes = await http.get(Uri.parse('$apiBase/api/analytics/funnel'), headers: headers);
      final roiRes = await http.get(Uri.parse('$apiBase/api/analytics/roi'), headers: headers);

      if (!mounted) return;

      if (funnelRes.statusCode == 200 && roiRes.statusCode == 200) {
        setState(() {
          _funnelData = jsonDecode(funnelRes.body);
          _roiData = jsonDecode(roiRes.body);
        });
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Error loading analytics: $e', isError: true);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Widget _buildFunnelView() {
    if (_funnelData == null) return const Center(child: Text('No data'));

    final byStatus = Map<String, int>.from(_funnelData!['byStatus'] ?? {});
    final bySource = (_funnelData!['bySource'] as Map<String, dynamic>? ?? {});

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Application Funnel', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: byStatus.entries.map((e) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(e.key.toUpperCase(), style: const TextStyle(fontWeight: FontWeight.w500)),
                        Text(e.value.toString(), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
          const SizedBox(height: 24),
          const Text('Source Effectiveness', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          ...bySource.entries.map((e) {
            final stats = e.value as Map<String, dynamic>;
            final total = stats['total'] ?? 0;
            final interviews = stats['interviews'] ?? 0;
            final offers = stats['offers'] ?? 0;
            final interviewRate = total > 0 ? (interviews / total * 100).toStringAsFixed(1) : '0.0';

            return Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text(e.key, style: const TextStyle(fontWeight: FontWeight.bold)),
                subtitle: Text('Total: $total | Interviews: $interviews ($interviewRate%) | Offers: $offers'),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildRoiView() {
    if (_roiData == null) return const Center(child: Text('No data'));

    final perKeyword = (_roiData!['perKeyword'] as Map<String, dynamic>? ?? {});
    final sortedKeys = perKeyword.keys.toList();
    // Sort by interview count desc
    sortedKeys.sort((a, b) {
      final ka = perKeyword[a] as Map<String, dynamic>;
      final kb = perKeyword[b] as Map<String, dynamic>;
      return (kb['interviews'] ?? 0).compareTo(ka['interviews'] ?? 0);
    });

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: sortedKeys.length,
      itemBuilder: (context, index) {
        final key = sortedKeys[index];
        final stats = perKeyword[key] as Map<String, dynamic>;
        final applied = stats['applied'] ?? 0;
        final interviews = stats['interviews'] ?? 0;
        final offers = stats['offers'] ?? 0;
        final rate = applied > 0 ? (interviews / applied * 100).toStringAsFixed(1) : '0.0';

        return Card(
          child: ListTile(
            title: Text(key, style: const TextStyle(fontWeight: FontWeight.bold)),
            subtitle: Text('In $applied apps -> $interviews interviews ($rate%)'),
            trailing: offers > 0 ? Chip(label: Text('$offers offers'), backgroundColor: Colors.green[100]) : null,
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.token == null) {
      return const Center(child: Text('Please login to view analytics'));
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Analytics'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Funnel'),
            Tab(text: 'Keyword ROI'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabController,
              children: [
                _buildFunnelView(),
                _buildRoiView(),
              ],
            ),
    );
  }
}
