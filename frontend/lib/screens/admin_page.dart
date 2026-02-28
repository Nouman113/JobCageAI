import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';

class AdminPage extends StatefulWidget {
  final String? token;
  const AdminPage({super.key, this.token});

  @override
  State<AdminPage> createState() => _AdminPageState();
}

class _AdminPageState extends State<AdminPage> {
  String _status = '';

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (widget.token != null) 'Authorization': 'Bearer ${widget.token}',
      };

  Future<void> _refreshJobs() async {
    setState(() => _status = 'Refreshing jobs...');
    try {
      final url = Uri.parse('$apiBase/api/admin/refresh-jobs');
      final res = await http.post(url, headers: _headers);
      if (!mounted) return;
      setState(() => _status = 'Refresh: ${res.statusCode} ${res.body}');
    } catch (e) {
      if (mounted) setState(() => _status = 'Error: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Admin Console', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          FilledButton(onPressed: _refreshJobs, child: const Text('Force Refresh Jobs')),
          if (_status.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(_status),
          ],
        ],
      ),
    );
  }
}
