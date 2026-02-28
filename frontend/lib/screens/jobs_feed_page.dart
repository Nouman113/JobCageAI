import 'dart:convert';
import 'dart:html' as html;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';
import '../models/job.dart';
import '../widgets/app_toast.dart';

class JobsFeedPage extends StatefulWidget {
  final String? token;
  final String variantKey;
  const JobsFeedPage({super.key, this.token, this.variantKey = ''});

  @override
  State<JobsFeedPage> createState() => _JobsFeedPageState();
}

class _JobsFeedPageState extends State<JobsFeedPage> {
  List<Job> _jobs = [];
  bool _loading = false;
  String _q = '';
  String _loc = '';
  String _source = ''; // single source filter
  bool _ranked = true;
  bool _showComponents = true;
  bool _showExplain = true;
  bool _showSalary = true;
  bool _showFreshness = true;
  bool _remoteOnly = false;
  bool _selectMode = false;
  final Set<String> _selected = {};
  Map<String, dynamic>? _profile;
  final Map<String, Map<String, dynamic>> _triage = {};

  List<Map<String, dynamic>> _saved = [];
  final TextEditingController _savedName = TextEditingController();

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (widget.token != null) 'Authorization': 'Bearer ${widget.token}',
      };

  Future<void> _loadSaved() async {
    try {
      final url = Uri.parse('$apiBase/api/saved-searches');
      final res = await http.get(url, headers: _headers);
      if (!mounted) return;
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final list = (data['searches'] as List<dynamic>? ?? []);
      setState(() => _saved = list.cast<Map<String, dynamic>>());
    } catch (_) {}
  }

  Future<void> _addSaved() async {
    final name = _savedName.text.trim();
    if (name.isEmpty) return;
    try {
      final url = Uri.parse('$apiBase/api/saved-searches');
      final res = await http.post(url,
          headers: _headers,
          body: jsonEncode({
            'name': name,
            'keywords': _q,
            'location': _loc,
            if (_source.isNotEmpty) 'source': _source,
          }));
      if (!mounted) return;
      if (res.statusCode == 200) {
        _savedName.clear();
        _loadSaved();
        showAppToast(context, 'Saved search added');
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Failed to save: $e', isError: true);
      }
    }
  }

  Future<void> _deleteSaved(String id) async {
    try {
      final url = Uri.parse('$apiBase/api/saved-searches/$id');
      final res = await http.delete(url, headers: _headers);
      if (!mounted) return;
      if (res.statusCode == 200) {
        _loadSaved();
        showAppToast(context, 'Saved search deleted');
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Failed to delete: $e', isError: true);
      }
    }
  }

  Future<void> _runDigest() async {
    try {
      final url = Uri.parse('$apiBase/api/saved-searches/digest');
      final res = await http.post(url, headers: _headers);
      if (!mounted) return;
      if (res.statusCode == 200) {
        showAppToast(context, 'Digest triggered');
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Digest failed: $e', isError: true);
      }
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final endpoint = _ranked ? '/api/jobs/ranked' : '/api/jobs';
      final params = <String, String>{
        if (_q.isNotEmpty) 'q': _q,
        if (_loc.isNotEmpty) 'location': _loc,
        if (_source.isNotEmpty) 'source': _source,
        if (_ranked && _showComponents) 'includeAts': 'true',
        if (_ranked && _showExplain) 'includeExplain': 'true',
        if (_ranked && _showSalary) 'includeSalary': 'true',
        if (_ranked && _showFreshness) 'includeFreshness': 'true',
        if (_remoteOnly) 'remote': 'true',
      };
      final url = Uri.parse('$apiBase$endpoint').replace(queryParameters: params);
      final res = await http.get(url, headers: _headers);
      if (!mounted) return;
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final list = (data['jobs'] as List<dynamic>);
      final jobs = list.map((e) => Job.fromJson(e as Map<String, dynamic>)).toList();
      setState(() => _jobs = jobs);
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Failed to load jobs: $e', isError: true);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadProfile() async {
    try {
      final url = Uri.parse('$apiBase/api/profile');
      final res = await http.get(url);
      if (!mounted) return;
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      setState(() => _profile = data);
    } catch (_) {}
  }

  Future<void> _apply(Job job) async {
    try {
      final url = Uri.parse('$apiBase/api/apply');
      final res = await http.post(url,
          headers: _headers,
          body: jsonEncode({
            'job': {
              'id': job.id,
              'title': job.title,
              'company': job.company,
            },
            if (_profile != null) 'applicant': _profile,
            'useTemplate': true,
            if (widget.variantKey.isNotEmpty) 'variantKey': widget.variantKey,
          }));
      if (!mounted) return;
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final status = data['status'];
      showAppToast(context, 'Apply status: $status', isError: status != 'ok');
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Apply failed: $e', isError: true);
      }
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
    _loadSaved();
    _loadProfile();
  }

  Widget _scoreRow(Job j) {
    final c = j.components ?? {};
    final ats = j.ats ?? {};
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Wrap(
        spacing: 8,
        runSpacing: 4,
        children: [
          if (j.score != null)
            Chip(avatar: const Icon(Icons.star_outline), label: Text('Score ${j.score!.toStringAsFixed(2)}')),
          if (c['lexical'] is num)
            Chip(avatar: const Icon(Icons.text_fields), label: Text('Lex ${(c['lexical'] as num).toDouble().toStringAsFixed(2)}')),
          if (c['embedding'] is num)
            Chip(avatar: const Icon(Icons.scatter_plot), label: Text('Emb ${(c['embedding'] as num).toDouble().toStringAsFixed(2)}')),
          Builder(builder: (context) {
            final comp = ats['components'];
            final cov = comp is Map<String, dynamic> ? comp['coverage'] : null;
            if (cov is num) {
              final pct = (cov * 100).round();
              return Chip(avatar: const Icon(Icons.assignment_turned_in_outlined), label: Text('ATS $pct%'));
            }
            return const SizedBox.shrink();
          }),
          if (_showFreshness && j.freshness != null) _freshnessChip(j.freshness!),
        ],
      ),
    );
  }

  Widget _freshnessChip(double f) {
    final pct = (f * 100).round();
    Color dotColor;
    if (f >= 0.66) {
      dotColor = Colors.green;
    } else if (f >= 0.33) {
      dotColor = Colors.orange;
    } else {
      dotColor = Colors.grey;
    }
    return Chip(
      avatar: Icon(Icons.fiber_manual_record, color: dotColor, size: 18),
      label: Text('Fresh $pct%'),
    );
  }

  String _formatSalary(Map<String, dynamic> s) {
    final min = (s['min'] is num) ? (s['min'] as num).toDouble() : null;
    final max = (s['max'] is num) ? (s['max'] as num).toDouble() : null;
    final currency = (s['currency'] ?? '').toString().toUpperCase();
    final period = (s['period'] ?? '').toString();
    String numToK(double v) {
      if (v >= 1000) return '${(v / 1000).round()}k';
      return v.toStringAsFixed(0);
    }
    final range = [min, max].whereType<double>().toList();
    String r;
    if (range.length == 2) {
      r = '${numToK(range[0])}–${numToK(range[1])}';
    } else if (range.length == 1) {
      r = numToK(range.first);
    } else {
      r = 'n/a';
    }
    final per = period.isNotEmpty ? (period == 'year' ? '/yr' : period == 'month' ? '/mo' : '/${period}') : '';
    final cur = currency.isNotEmpty ? '$currency ' : '';
    return '$cur$r $per'.trim();
  }

  Widget _salaryRow(Job j) {
    final s = j.salary;
    if (!_showSalary || s == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Wrap(
        spacing: 8,
        runSpacing: 4,
        children: [
          Chip(avatar: const Icon(Icons.payments_outlined), label: Text('Salary ${_formatSalary(s)}')),
        ],
      ),
    );
  }

  Widget _explainPanel(Job j) {
    if (!_showExplain || j.explain == null) return const SizedBox.shrink();
    final e = j.explain!;
    final matched = (e['matchedSkills'] as List<dynamic>? ?? []).cast<String>();
    final missing = (e['missingSkills'] as List<dynamic>? ?? []).cast<String>();
    final align = (e['roleAlignment'] ?? '').toString();
    final locw = (e['locationWeight'] is num) ? (e['locationWeight'] as num).toDouble() : null;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Explain-Why', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 4),
          if (align.isNotEmpty) Text('Role: $align'),
          if (locw != null) Text('Location weight: ${locw.toStringAsFixed(2)}'),
          const SizedBox(height: 4),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              ...matched.map((m) => Chip(avatar: const Icon(Icons.check_circle_outline), label: Text(m))),
              ...missing.map((m) => Chip(avatar: const Icon(Icons.error_outline), label: Text(m))),
            ],
          )
        ],
      ),
    );
  }

  Future<Map<String, dynamic>> _getTriage(String jobId) async {
    if (_triage[jobId] != null) return _triage[jobId]!;
    try {
      final url = Uri.parse('$apiBase/api/triage/$jobId');
      final res = await http.get(url, headers: _headers);
      if (!mounted) return {'tags': [], 'snoozeUntil': null};
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      _triage[jobId] = data;
      return data;
    } catch (_) {
      return {'tags': [], 'snoozeUntil': null};
    }
  }

  Future<void> _addTag(String jobId, String tag) async {
    if (tag.trim().isEmpty) return;
    try {
      final url = Uri.parse('$apiBase/api/triage/$jobId/tag');
      final res = await http.post(url, headers: _headers, body: jsonEncode({'tags': [tag.trim()]}));
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() => _triage[jobId] = data);
      }
    } catch (_) {}
  }

  Future<void> _removeTag(String jobId, String tag) async {
    try {
      final url = Uri.parse('$apiBase/api/triage/$jobId/tag/$tag');
      final res = await http.delete(url, headers: _headers);
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() => _triage[jobId] = data);
      }
    } catch (_) {}
  }

  Future<void> _snooze(String jobId, int days) async {
    try {
      final until = DateTime.now().add(Duration(days: days)).toIso8601String();
      final url = Uri.parse('$apiBase/api/triage/$jobId/snooze');
      final res = await http.post(url, headers: _headers, body: jsonEncode({'until': until}));
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() => _triage[jobId] = data);
      }
    } catch (_) {}
  }

  Future<void> _unsnooze(String jobId) async {
    try {
      final url = Uri.parse('$apiBase/api/triage/$jobId/snooze');
      final res = await http.post(url, headers: _headers, body: jsonEncode({'until': null}));
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() => _triage[jobId] = data);
      }
    } catch (_) {}
  }

  Widget _triageSection(Job j) {
    return FutureBuilder<Map<String, dynamic>>(
      future: _getTriage(j.id),
      builder: (ctx, snap) {
        final tri = snap.data ?? _triage[j.id] ?? {'tags': [], 'snoozeUntil': null};
        final tags = (tri['tags'] as List<dynamic>? ?? []).cast<String>();
        final snoozeUntil = (tri['snoozeUntil'] ?? '') as String;
        return Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: [
                  const Text('Tags:'),
                  ...tags.map((t) => InputChip(
                        label: Text(t),
                        onDeleted: () => _removeTag(j.id, t),
                      )),
                  ActionChip(
                    label: const Text('Add tag'),
                    avatar: const Icon(Icons.add),
                    onPressed: () async {
                      final controller = TextEditingController();
                      final tag = await showDialog<String>(
                        context: context,
                        builder: (dctx) => AlertDialog(
                          title: const Text('Add tag'),
                          content: TextField(controller: controller, decoration: const InputDecoration(hintText: 'e.g., shortlisted')),
                          actions: [
                            TextButton(onPressed: () => Navigator.pop(dctx), child: const Text('Cancel')),
                            TextButton(onPressed: () => Navigator.pop(dctx, controller.text.trim()), child: const Text('Add')),
                          ],
                        ),
                      );
                      if (tag != null && tag.trim().isNotEmpty) {
                        await _addTag(j.id, tag.trim());
                      }
                    },
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  const Text('Snooze:'),
                  const SizedBox(width: 8),
                  OutlinedButton(onPressed: () => _snooze(j.id, 3), child: const Text('3 days')),
                  const SizedBox(width: 6),
                  OutlinedButton(onPressed: () => _snooze(j.id, 7), child: const Text('7 days')),
                  const SizedBox(width: 12),
                  if (snoozeUntil.isNotEmpty) ...[
                    Text('until ${DateTime.tryParse(snoozeUntil)?.toLocal().toString().split('.').first ?? snoozeUntil}'),
                    const SizedBox(width: 8),
                    TextButton(onPressed: () => _unsnooze(j.id), child: const Text('Unsnooze')),
                  ]
                ],
              )
            ],
          ),
        );
      },
    );
  }

  Future<void> _buildResume(Job j) async {
    try {
      final url = Uri.parse('$apiBase/api/resume/build');
      final res = await http.post(url,
          headers: _headers,
          body: jsonEncode({
            'job': {'id': j.id, 'title': j.title, 'company': j.company},
            if (widget.variantKey.isNotEmpty) 'variantKey': widget.variantKey,
          }));
      if (!mounted) return;
      if (res.statusCode == 200) {
        showAppToast(context, 'Resume built');
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Resume build failed: $e', isError: true);
      }
    }
  }

  Future<void> _sendSlackSelected() async {
    if (_selected.isEmpty) return;
    final selectedJobs = _jobs.where((j) => _selected.contains(j.id)).toList();
    final lines = selectedJobs
        .map((j) => '• ${j.title} @ ${j.company} — ${j.url.isNotEmpty ? j.url : ''}')
        .join('\n');
    await _sendSlackText('Curated jobs:\n$lines');
  }

  Future<void> _sendSlackText(String text) async {
    try {
      final url = Uri.parse('$apiBase/api/slack/notify');
      final res = await http.post(url, headers: _headers, body: jsonEncode({'text': text}));
      if (!mounted) return;
      if (res.statusCode == 200) {
        showAppToast(context, 'Sent to Slack');
      } else {
        showAppToast(context, 'Slack failed: ${res.statusCode}', isError: true);
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Slack error: $e', isError: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final sourceOptions = const ['Indeed', 'LinkedIn', 'Gov'];
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      decoration: const InputDecoration(labelText: 'Keywords', prefixIcon: Icon(Icons.search)),
                      onChanged: (v) => _q = v,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      decoration: const InputDecoration(labelText: 'Location', prefixIcon: Icon(Icons.place_outlined)),
                      onChanged: (v) => _loc = v,
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    onPressed: _loading ? null : _load,
                    icon: const Icon(Icons.search),
                    label: const Text('Search'),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  ToggleButtons(
                    isSelected: [_ranked, !_ranked],
                    onPressed: (i) => setState(() => _ranked = i == 0),
                    children: const [
                      Padding(padding: EdgeInsets.symmetric(horizontal: 12), child: Text('Ranked')),
                      Padding(padding: EdgeInsets.symmetric(horizontal: 12), child: Text('Raw')),
                    ],
                  ),
                  FilterChip(
                    selected: _showComponents,
                    label: const Text('Show scoring components'),
                    onSelected: (v) => setState(() => _showComponents = v),
                  ),
                  FilterChip(
                    selected: _showExplain,
                    label: const Text('Explain-Why details'),
                    onSelected: (v) => setState(() => _showExplain = v),
                  ),
                  FilterChip(
                    selected: _showSalary,
                    label: const Text('Salary chips'),
                    onSelected: (v) => setState(() => _showSalary = v),
                  ),
                  FilterChip(
                    selected: _showFreshness,
                    label: const Text('Freshness indicator'),
                    onSelected: (v) => setState(() => _showFreshness = v),
                  ),
                  FilterChip(
                    selected: _remoteOnly,
                    label: const Text('Remote only'),
                    onSelected: (v) => setState(() => _remoteOnly = v),
                  ),
                  const Text('Source:'),
                  DropdownButton<String>(
                    value: _source.isEmpty ? null : _source,
                    hint: const Text('Any'),
                    items: sourceOptions.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                    onChanged: (v) => setState(() => _source = v ?? ''),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 220,
                    child: TextField(
                      controller: _savedName,
                      decoration: const InputDecoration(labelText: 'Save current search as...'),
                    ),
                  ),
                  IconButton(onPressed: _addSaved, icon: const Icon(Icons.bookmark_add_outlined)),
                  OutlinedButton.icon(onPressed: _runDigest, icon: const Icon(Icons.email_outlined), label: const Text('Run Digest')),
                  FilterChip(
                    selected: _selectMode,
                    label: const Text('Select for Slack'),
                    onSelected: (v) => setState(() => _selectMode = v),
                  ),
                  OutlinedButton.icon(
                    onPressed: _selected.isEmpty ? null : _sendSlackSelected,
                    icon: const Icon(Icons.send_to_mobile_outlined),
                    label: const Text('Send selected to Slack'),
                  ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: ListView.builder(
                        itemCount: _jobs.length,
                        itemBuilder: (ctx, i) {
                          final j = _jobs[i];
                          return Card(
                            margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(j.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                                      ),
                                      Chip(label: Text(j.source)),
                                      if (_selectMode)
                                        Checkbox(
                                          value: _selected.contains(j.id),
                                          onChanged: (v) {
                                            setState(() {
                                              if (v == true) {
                                                _selected.add(j.id);
                                              } else {
                                                _selected.remove(j.id);
                                              }
                                            });
                                          },
                                        ),
                                    ],
                                  ),
                                  Text('${j.company} • ${j.location}${j.remote ? ' • Remote' : ''}'),
                                  if (_showComponents) _scoreRow(j),
                                  _salaryRow(j),
                                  _explainPanel(j),
                                  const SizedBox(height: 8),
                                  Row(
                                    children: [
                                      OutlinedButton.icon(
                                        onPressed: () => _apply(j),
                                        icon: const Icon(Icons.send_outlined),
                                        label: const Text('Apply'),
                                      ),
                                      const SizedBox(width: 8),
                                      OutlinedButton.icon(
                                        onPressed: () => j.url.isNotEmpty ? _openUrl(j.url) : null,
                                        icon: const Icon(Icons.open_in_new),
                                        label: const Text('View'),
                                      ),
                                      const SizedBox(width: 8),
                                      OutlinedButton.icon(
                                        onPressed: () => _buildResume(j),
                                        icon: const Icon(Icons.description_outlined),
                                        label: const Text('Build Resume'),
                                      ),
                                    ],
                                  )
                                  ,
                                  _triageSection(j),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                    Container(width: 1, color: Theme.of(context).dividerColor),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Padding(
                            padding: EdgeInsets.all(12),
                            child: Text('Saved Searches', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                          ),
                          Expanded(
                            child: RefreshIndicator(
                              onRefresh: _loadSaved,
                              child: ListView.builder(
                                itemCount: _saved.length,
                                itemBuilder: (ctx, i) {
                                  final s = _saved[i];
                                  return ListTile(
                                    title: Text(s['name'] ?? '—'),
                                    subtitle: Text('${s['keywords'] ?? ''} • ${s['location'] ?? ''}${s['source'] != null ? ' • ${s['source']}' : ''}'),
                                    trailing: IconButton(
                                      icon: const Icon(Icons.delete_outline),
                                      onPressed: () => _deleteSaved(s['id'].toString()),
                                    ),
                                  );
                                },
                              ),
                            ),
                          ),
                        ],
                      ),
                    )
                  ],
                ),
        ),
      ],
    );
  }

  void _openUrl(String url) {
    try {
      html.window.open(url, '_blank');
    } catch (_) {}
  }
}
