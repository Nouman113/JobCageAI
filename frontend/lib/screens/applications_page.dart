import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';

class ApplicationsPage extends StatefulWidget {
  final String? token;
  const ApplicationsPage({super.key, this.token});

  @override
  State<ApplicationsPage> createState() => _ApplicationsPageState();
}

class _ApplicationsPageState extends State<ApplicationsPage> {
  List<Map<String, dynamic>> _apps = [];
  bool _loading = false;
  final List<String> _columns = ['applied', 'screening', 'interview', 'offer', 'rejected', 'archived'];

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (widget.token != null) 'Authorization': 'Bearer ${widget.token}',
      };

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final url = Uri.parse('$apiBase/api/applications');
      final res = await http.get(url, headers: _headers);
      final decoded = jsonDecode(res.body);
      List<dynamic> raw;
      if (decoded is List) {
        raw = decoded;
      } else if (decoded is Map && decoded['applications'] is List) {
        raw = decoded['applications'] as List<dynamic>;
      } else {
        raw = const [];
      }
      final list = raw.map((e) => (e as Map).cast<String, dynamic>()).toList();
      setState(() => _apps = list);
    } catch (_) {
    } finally {
      setState(() => _loading = false);
    }
  }

  Future<void> _updateStatus(String id, String status) async {
    try {
      final url = Uri.parse('$apiBase/api/applications/$id/status');
      await http.put(url, headers: _headers, body: jsonEncode({'status': status}));
      _load();
    } catch (_) {}
  }

  Future<void> _addNote(String id, String text) async {
    try {
      final url = Uri.parse('$apiBase/api/applications/$id/note');
      await http.post(url, headers: _headers, body: jsonEncode({'note': text}));
      _load();
    } catch (_) {}
  }

  Future<void> _addTask(String id, String text) async {
    try {
      final url = Uri.parse('$apiBase/api/applications/$id/task');
      await http.post(url, headers: _headers, body: jsonEncode({'task': text}));
      _load();
    } catch (_) {}
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Widget _buildKanban() {
    return ListView.builder(
      scrollDirection: Axis.horizontal,
      itemCount: _columns.length,
      itemBuilder: (ctx, i) {
        final col = _columns[i];
        final colApps = _apps.where((a) => (a['status'] ?? 'applied') == col).toList();
        return Container(
          width: 300,
          margin: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: Colors.grey.shade100,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: Colors.grey.shade300),
          ),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(12),
                child: Text(col.toUpperCase(), style: const TextStyle(fontWeight: FontWeight.bold)),
              ),
              Expanded(
                child: ListView.builder(
                  itemCount: colApps.length,
                  itemBuilder: (c, idx) {
                    final app = colApps[idx];
                    return Draggable<String>(
                      data: app['id'],
                      feedback: Material(
                        elevation: 4,
                        child: Container(
                          width: 280,
                          padding: const EdgeInsets.all(12),
                          color: Colors.white,
                          child: Text(app['jobTitle'] ?? 'Job'),
                        ),
                      ),
                      childWhenDragging: Opacity(opacity: 0.5, child: _appCard(app)),
                      child: _appCard(app),
                    );
                  },
                ),
              ),
              DragTarget<String>(
                onWillAccept: (_) => true,
                onAccept: (id) => _updateStatus(id, col),
                builder: (ctx, cand, rej) {
                  return Container(
                    height: 50,
                    alignment: Alignment.center,
                    color: cand.isNotEmpty ? Colors.blue.withOpacity(0.1) : Colors.transparent,
                    child: const Text('Drop here to move'),
                  );
                },
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _appCard(Map<String, dynamic> app) {
    final rawNotes = (app['notes'] as List<dynamic>? ?? []);
    final rawTasks = (app['tasks'] as List<dynamic>? ?? []);
    final rawPlan = (app['followupPlan'] as List<dynamic>? ?? []);
    final notes = rawNotes.map((n) {
      if (n is Map) return (n['text'] ?? '').toString();
      return n.toString();
    }).where((s) => s.isNotEmpty).toList();
    final tasks = rawTasks.map((t) {
      if (t is Map) return (t['title'] ?? '').toString();
      return t.toString();
    }).where((s) => s.isNotEmpty).toList();
    DateTime? nextFollow;
    final now = DateTime.now().toUtc();
    for (final v in rawPlan) {
      final s = v.toString();
      if (s.isEmpty) continue;
      DateTime? dt;
      try {
        dt = DateTime.parse(s);
      } catch (_) {
        dt = null;
      }
      if (dt == null) continue;
      if (!dt.toUtc().isAfter(now)) continue;
      if (nextFollow == null || dt.isBefore(nextFollow!)) {
        nextFollow = dt;
      }
    }
    String? nextFollowLabel;
    if (nextFollow != null) {
      final local = nextFollow!.toLocal();
      final iso = local.toIso8601String();
      nextFollowLabel = iso.split('T').first;
    }
    return Card(
      margin: const EdgeInsets.all(8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(app['jobTitle'] ?? '?', style: const TextStyle(fontWeight: FontWeight.bold)),
            Text(app['company'] ?? '?'),
            const SizedBox(height: 8),
            if (notes.isNotEmpty) ...[
              const Text('Notes:', style: TextStyle(fontSize: 12, color: Colors.grey)),
              ...notes.map((n) => Text('• $n', style: const TextStyle(fontSize: 12))),
              const SizedBox(height: 4),
            ],
            if (tasks.isNotEmpty) ...[
              const Text('Tasks:', style: TextStyle(fontSize: 12, color: Colors.grey)),
              ...tasks.map((t) => Text('□ $t', style: const TextStyle(fontSize: 12))),
              const SizedBox(height: 4),
            ],
            if (nextFollowLabel != null) ...[
              const Text('Next follow-up:', style: TextStyle(fontSize: 12, color: Colors.grey)),
              Text(nextFollowLabel, style: const TextStyle(fontSize: 12)),
              const SizedBox(height: 4),
            ],
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                IconButton(
                  icon: const Icon(Icons.note_add_outlined, size: 20),
                  onPressed: () async {
                    final c = TextEditingController();
                    final t = await showDialog<String>(
                      context: context,
                      builder: (d) => AlertDialog(
                        title: const Text('Add Note'),
                        content: TextField(controller: c),
                        actions: [
                          TextButton(onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
                          TextButton(onPressed: () => Navigator.pop(d, c.text), child: const Text('Add')),
                        ],
                      ),
                    );
                    if (t != null && t.isNotEmpty) _addNote(app['id'], t);
                  },
                ),
                IconButton(
                  icon: const Icon(Icons.check_box_outlined, size: 20),
                  onPressed: () async {
                    final c = TextEditingController();
                    final t = await showDialog<String>(
                      context: context,
                      builder: (d) => AlertDialog(
                        title: const Text('Add Task'),
                        content: TextField(controller: c),
                        actions: [
                          TextButton(onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
                          TextButton(onPressed: () => Navigator.pop(d, c.text), child: const Text('Add')),
                        ],
                      ),
                    );
                    if (!context.mounted) return;
                    if (t != null && t.isNotEmpty) _addTask(app['id'], t);
                  },
                ),
              ],
            )
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return _buildKanban();
  }
}
