import 'dart:convert';
import 'dart:html' as html;
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';
import '../models/job.dart';
import '../widgets/app_toast.dart';

class TailorResumePage extends StatefulWidget {
  final String? token;
  final String variantKey;
  const TailorResumePage({super.key, this.token, this.variantKey = ''});

  @override
  State<TailorResumePage> createState() => _TailorResumePageState();
}

class _TailorResumePageState extends State<TailorResumePage> {
  final TextEditingController _jobDesc = TextEditingController();
  final TextEditingController _resumeText = TextEditingController();
  String _tailored = '';
  bool _loading = false;
  final TextEditingController _overlayHeading = TextEditingController();
  final TextEditingController _overlaySubheading = TextEditingController();
  bool _overlayLoading = false;
  List<String> _variants = [];
  String? _selectedVariant;
  final List<MapEntry<String, String>> _replacements = [];
  final Map<String, List<MapEntry<String, String>>> _presets = {};
  final TextEditingController _presetNameCtrl = TextEditingController();
  List<Job> _jobs = [];
  String? _selectedJobId;
  bool _loadingJobs = false;
  double _wipeTopHeight = 0;
  String _wipePreset = 'auto';
  Map<String, dynamic>? _profileOverride;
  List<String> _scrubKeywords = [];
  bool _scrubLoading = false;
  final TextEditingController _nameCtrl = TextEditingController();
  final TextEditingController _emailCtrl = TextEditingController();
  final TextEditingController _phoneCtrl = TextEditingController();
  final TextEditingController _summaryCtrl = TextEditingController();
  final TextEditingController _skillsCtrl = TextEditingController();
  String _scrubText = '';
  String _intensity = 'balanced';
  String _targetRole = 'auto';

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (widget.token != null) 'Authorization': 'Bearer ${widget.token}',
      };

  @override
  void initState() {
    super.initState();
    _loadVariants();
    _loadJobs();
    _loadSavedProfile();
  }

  Future<void> _loadVariants() async {
    try {
      final url = Uri.parse('$apiBase/api/resume/variants');
      final res = await http.get(url, headers: _headers);
      final list = (jsonDecode(res.body) as List<dynamic>).cast<String>();
      setState(() {
        _variants = list;
        if (widget.variantKey.isNotEmpty && _variants.contains(widget.variantKey)) {
          _selectedVariant = widget.variantKey;
        } else if (_variants.isNotEmpty) {
          _selectedVariant = _variants.first;
        }
      });
    } catch (_) {}
  }

  Future<void> _loadJobs() async {
    setState(() => _loadingJobs = true);
    try {
      final url = Uri.parse('$apiBase/api/jobs/ranked?limit=20');
      final res = await http.get(url, headers: _headers);
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final list = (data['jobs'] as List<dynamic>? ?? [])
          .map((j) => Job.fromJson(j as Map<String, dynamic>))
          .toList();
      if (!mounted) return;
      setState(() {
        _jobs = list;
      });
    } catch (_) {} finally {
      if (mounted) {
        setState(() => _loadingJobs = false);
      }
    }
  }

  Future<void> _loadSavedProfile() async {
    try {
      final url = Uri.parse('$apiBase/api/profile');
      final res = await http.get(url, headers: _headers);
      if (res.statusCode != 200) return;
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      setState(() {
        _profileOverride = data;
      });
      _loadPresetsFromProfile();
      _syncProfileEditors();
    } catch (_) {}
  }

  void _syncProfileEditors() {
    final p = _profileOverride ?? {};
    _nameCtrl.text = (p['name'] ?? '').toString();
    _emailCtrl.text = (p['email'] ?? '').toString();
    _phoneCtrl.text = (p['phone'] ?? '').toString();
    _summaryCtrl.text = (p['summary'] ?? '').toString();
    final skills = (p['skills'] as List<dynamic>? ?? []).map((e) => e.toString()).toList();
    _skillsCtrl.text = skills.join(', ');
  }

  void _applyProfileEdits() {
    final skills = _skillsCtrl.text
        .split(',')
        .map((s) => s.trim())
        .where((s) => s.isNotEmpty)
        .toList();
    setState(() {
      _profileOverride = {
        ...(_profileOverride ?? {}),
        'name': _nameCtrl.text.trim().isEmpty ? null : _nameCtrl.text.trim(),
        'email': _emailCtrl.text.trim().isEmpty ? null : _emailCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim().isEmpty ? null : _phoneCtrl.text.trim(),
        'summary': _summaryCtrl.text.trim().isEmpty ? null : _summaryCtrl.text.trim(),
        'skills': skills,
      };
    });
  }

  String get _currentVariantKey {
    final fromSelected = _selectedVariant?.trim();
    if (fromSelected != null && fromSelected.isNotEmpty) return fromSelected;
    final fromWidget = widget.variantKey.trim();
    if (fromWidget.isNotEmpty) return fromWidget;
    return 'default';
  }

  void _loadPresetsFromProfile() {
    final p = _profileOverride ?? {};
    _presets.clear();
    final vKey = _currentVariantKey;
    final variantRoot = p['variantPresets'];
    if (variantRoot is Map && variantRoot[vKey] is Map) {
      final raw = variantRoot[vKey];
      if (raw is Map) {
        raw.forEach((key, value) {
          final name = key.toString();
          final list = <MapEntry<String, String>>[];
          if (value is List) {
            for (final item in value) {
              if (item is Map) {
                final from = (item['from'] ?? '').toString();
                final to = (item['to'] ?? '').toString();
                if (from.isNotEmpty) {
                  list.add(MapEntry(from, to));
                }
              }
            }
          }
          if (list.isNotEmpty) {
            _presets[name] = list;
          }
        });
      }
    } else {
      final raw = p['replacePresets'];
      if (raw is Map) {
        raw.forEach((key, value) {
          final name = key.toString();
          final list = <MapEntry<String, String>>[];
          if (value is List) {
            for (final item in value) {
              if (item is Map) {
                final from = (item['from'] ?? '').toString();
                final to = (item['to'] ?? '').toString();
                if (from.isNotEmpty) {
                  list.add(MapEntry(from, to));
                }
              }
            }
          }
          if (list.isNotEmpty) {
            _presets[name] = list;
          }
        });
      }
    }
    if (_presets.isNotEmpty && !_presets.containsKey(_presetNameCtrl.text)) {
      _presetNameCtrl.text = _presets.keys.first;
    }
  }

  Future<void> _savePresetsToProfile() async {
    final vKey = _currentVariantKey;
    final map = <String, List<Map<String, String>>>{};
    _presets.forEach((name, items) {
      map[name] = items
          .where((e) => e.key.isNotEmpty)
          .map((e) => {'from': e.key, 'to': e.value})
          .toList();
    });
    final existing = Map<String, dynamic>.from((_profileOverride?['variantPresets'] as Map?)?.map((key, value) {
          return MapEntry(key.toString(), value);
        }) ??
        {});
    existing[vKey] = map;
    setState(() {
      _profileOverride = {
        ...(_profileOverride ?? {}),
        'variantPresets': existing,
      };
    });
    try {
      final url = Uri.parse('$apiBase/api/profile');
      await http.post(
        url,
        headers: _headers,
        body: jsonEncode(_profileOverride),
      );
    } catch (_) {}
  }

  Future<void> _saveCurrentAsPreset() async {
    final name = _presetNameCtrl.text.trim();
    if (name.isEmpty) {
      showAppToast(context, 'Enter preset name first', isError: true);
      return;
    }
    if (_replacements.isEmpty) {
      showAppToast(context, 'Add at least one replacement', isError: true);
      return;
    }
    setState(() {
      _presets[name] = List<MapEntry<String, String>>.from(_replacements);
    });
    await _savePresetsToProfile();
    showAppToast(context, 'Preset saved');
  }

  Future<void> _deletePreset() async {
    final name = _presetNameCtrl.text.trim();
    if (name.isEmpty) return;
    if (!_presets.containsKey(name)) return;
    setState(() {
      _presets.remove(name);
    });
    await _savePresetsToProfile();
    showAppToast(context, 'Preset deleted');
  }

  void _applyPreset() {
    final name = _presetNameCtrl.text.trim();
    if (name.isEmpty) {
      showAppToast(context, 'Select a preset first', isError: true);
      return;
    }
    final items = _presets[name];
    if (items == null || items.isEmpty) {
      showAppToast(context, 'Preset is empty', isError: true);
      return;
    }
    setState(() {
      _replacements
        ..clear()
        ..addAll(items);
    });
  }

  Future<void> _tailor() async {
    setState(() => _loading = true);
    try {
      final url = Uri.parse('$apiBase/api/resume/tailor');
      final res = await http.post(url,
          headers: _headers,
          body: jsonEncode({
            'description': _jobDesc.text,
            'resume': _resumeText.text,
            'intensity': _intensity,
            'targetRole': _targetRole,
            if (_profileOverride != null) 'profileOverride': _profileOverride,
            if (_replacements.isNotEmpty)
              'replaceMap': {
                for (final e in _replacements) e.key: e.value,
              },
          }));
      if (!mounted) return;
      final data = jsonDecode(res.body);
      setState(() => _tailored = data['tailored'] ?? '');
    } catch (e) {
      showAppToast(context, 'Error: $e', isError: true);
    } finally {
      setState(() => _loading = false);
    }
  }

  Future<void> _downloadPdf() async {
    try {
      Job? job;
      for (final j in _jobs) {
        if (j.id == _selectedJobId) {
          job = j;
          break;
        }
      }
      final body = <String, dynamic>{
        if (job != null)
          'job': {
            'id': job.id,
            'title': job.title,
            'company': job.company,
            'description': _jobDesc.text,
          },
        if (_selectedVariant != null) 'variantKey': _selectedVariant,
        if (_profileOverride != null) 'profileOverride': _profileOverride,
        'intensity': _intensity,
        'targetRole': _targetRole,
        if (_replacements.isNotEmpty)
          'replaceMap': {
            for (final e in _replacements) e.key: e.value,
          },
      };
      final url = Uri.parse('$apiBase/api/resume/build');
      final res = await http.post(url, headers: _headers, body: jsonEncode(body));
      if (res.statusCode != 200) {
        showAppToast(context, 'Build failed: ${res.statusCode}', isError: true);
        return;
      }
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final filename = data['filename'] as String? ?? '';
      if (filename.isEmpty) {
        showAppToast(context, 'Build failed: missing filename', isError: true);
        return;
      }
      final downloadUri = Uri.parse('$apiBase/api/resume/download/$filename');
      final pdfRes = await http.get(downloadUri, headers: _headers);
      if (pdfRes.statusCode == 200) {
        final blob = html.Blob([pdfRes.bodyBytes], 'application/pdf');
        final u = html.Url.createObjectUrlFromBlob(blob);
        html.AnchorElement(href: u)
          ..setAttribute('download', filename)
          ..click();
        html.Url.revokeObjectUrl(u);
      } else {
        showAppToast(context, 'Download failed: ${pdfRes.statusCode}', isError: true);
      }
    } catch (e) {
      showAppToast(context, 'Download failed: $e', isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Tailor Resume', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          Row(
            children: [
              FilledButton.icon(
                onPressed: _scrubLoading ? null : _pickAndScrubResume,
                icon: const Icon(Icons.upload_file),
                label: _scrubLoading
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Upload Base CV (PDF/DOCX/TXT)'),
              ),
              const SizedBox(width: 12),
              if (_profileOverride != null)
                const Text(
                  'Base CV imported',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500),
                ),
            ],
          ),
          if (_scrubKeywords.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: _scrubKeywords
                  .take(10)
                  .map((k) => Chip(
                        label: Text(k),
                        visualDensity: VisualDensity.compact,
                      ))
                  .toList(),
            ),
          ],
          if (_scrubText.isNotEmpty) ...[
            const SizedBox(height: 8),
            const Text('Extracted CV text (from upload)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
            const SizedBox(height: 4),
            Container(
              height: 160,
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                border: Border.all(color: Colors.grey),
                borderRadius: BorderRadius.circular(4),
              ),
              child: SingleChildScrollView(
                child: SelectableText(
                  _scrubText,
                  style: const TextStyle(fontSize: 12),
                ),
              ),
            ),
          ],
          if (_profileOverride != null) ...[
            const SizedBox(height: 16),
            const Text('Base CV profile (editable)', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            TextField(
              controller: _nameCtrl,
              decoration: const InputDecoration(labelText: 'Name'),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _emailCtrl,
                    decoration: const InputDecoration(labelText: 'Email'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _phoneCtrl,
                    decoration: const InputDecoration(labelText: 'Phone'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _summaryCtrl,
              maxLines: 4,
              decoration: const InputDecoration(
                labelText: 'Summary (optional)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _skillsCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Skills (comma separated)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: OutlinedButton(
                onPressed: _applyProfileEdits,
                child: const Text('Apply profile changes'),
              ),
            ),
            const SizedBox(height: 24),
          ],
          const SizedBox(height: 24),
          const Text('Job-specific CV heading overlay (PDF)', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _overlayHeading,
                  decoration: const InputDecoration(labelText: 'Heading (e.g. Role @ Company)'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _overlaySubheading,
                  decoration: const InputDecoration(labelText: 'Subheading (optional)'),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton.icon(
                onPressed: _overlayLoading ? null : _pickAndOverlayPdf,
                icon: const Icon(Icons.picture_as_pdf),
                label: _overlayLoading
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Upload PDF & apply heading'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              const Text('Header wipe', style: TextStyle(fontSize: 12)),
              const SizedBox(width: 8),
              DropdownButton<String>(
                value: _wipePreset,
                items: const [
                  DropdownMenuItem(value: 'auto', child: Text('Auto detect')),
                  DropdownMenuItem(value: 'light', child: Text('Light wipe')),
                  DropdownMenuItem(value: 'strong', child: Text('Strong wipe')),
                ],
                onChanged: (v) {
                  if (v == null) return;
                  setState(() {
                    _wipePreset = v;
                    if (v == 'auto') {
                      _wipeTopHeight = 0;
                    } else if (v == 'light') {
                      _wipeTopHeight = 120;
                    } else {
                      _wipeTopHeight = 220;
                    }
                  });
                },
              ),
            ],
          ),
          const SizedBox(height: 24),
          const Text('Keyword replacements across CV', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          if (_presets.isNotEmpty || true) ...[
            Row(
              children: [
                Expanded(
                  child: DropdownButton<String>(
                    isExpanded: true,
                    value: _presets.containsKey(_presetNameCtrl.text.trim())
                        ? _presetNameCtrl.text.trim()
                        : (_presets.isNotEmpty ? _presets.keys.first : null),
                    hint: const Text('Select preset'),
                    items: _presets.keys
                        .map(
                          (name) => DropdownMenuItem(
                            value: name,
                            child: Text(name),
                          ),
                        )
                        .toList(),
                    onChanged: (value) {
                      if (value == null) return;
                      setState(() {
                        _presetNameCtrl.text = value;
                      });
                    },
                  ),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  width: 120,
                  child: TextField(
                    controller: _presetNameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Preset name',
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  onPressed: _applyPreset,
                  icon: const Icon(Icons.playlist_add_check),
                  tooltip: 'Apply preset',
                ),
                IconButton(
                  onPressed: _saveCurrentAsPreset,
                  icon: const Icon(Icons.save),
                  tooltip: 'Save current as preset',
                ),
                IconButton(
                  onPressed: _deletePreset,
                  icon: const Icon(Icons.delete),
                  tooltip: 'Delete preset',
                ),
              ],
            ),
            const SizedBox(height: 8),
          ],
          _ReplacementEditor(
            items: _replacements,
            onChanged: (items) {
              setState(() {
                _replacements
                  ..clear()
                  ..addAll(items);
              });
            },
          ),
          const SizedBox(height: 24),
          if (_jobs.isNotEmpty) ...[
            const Text('Pick job to prefill', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: DropdownButton<String>(
                    value: _selectedJobId,
                    isExpanded: true,
                    hint: const Text('Select job from feed'),
                    items: _jobs
                        .map(
                          (j) => DropdownMenuItem(
                            value: j.id,
                            child: Text(
                              '${j.title} @ ${j.company}',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: (id) {
                      setState(() {
                        _selectedJobId = id;
                        Job? job;
                        for (final j in _jobs) {
                          if (j.id == id) {
                            job = j;
                            break;
                          }
                        }
                        if (job != null) {
                          _jobDesc.text = job.description;
                          final headingParts = <String>[];
                          if (job.title.isNotEmpty) headingParts.add(job.title);
                          if (job.company.isNotEmpty) headingParts.add(job.company);
                          _overlayHeading.text = headingParts.join(' @ ');
                        }
                      });
                    },
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  onPressed: _loadingJobs ? null : _loadJobs,
                  icon: _loadingJobs
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.refresh),
                ),
              ],
            ),
            const SizedBox(height: 24),
          ],
          if (_variants.isNotEmpty) ...[
            DropdownButton<String>(
              value: _selectedVariant,
              hint: const Text('Select Base Resume Variant'),
              items: _variants.map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
              onChanged: (v) => setState(() => _selectedVariant = v),
            ),
            const SizedBox(height: 8),
          ],
          Row(
            children: [
              const Text('Target role type:'),
              const SizedBox(width: 12),
              ChoiceChip(
                label: const Text('Auto'),
                selected: _targetRole == 'auto',
                onSelected: (_) {
                  setState(() {
                    _targetRole = 'auto';
                  });
                },
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: const Text('Backend'),
                selected: _targetRole == 'backend',
                onSelected: (_) {
                  setState(() {
                    _targetRole = 'backend';
                  });
                },
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: const Text('Frontend'),
                selected: _targetRole == 'frontend',
                onSelected: (_) {
                  setState(() {
                    _targetRole = 'frontend';
                  });
                },
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: const Text('Data'),
                selected: _targetRole == 'data',
                onSelected: (_) {
                  setState(() {
                    _targetRole = 'data';
                  });
                },
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              const Text('Tailoring intensity:'),
              const SizedBox(width: 12),
              ChoiceChip(
                label: const Text('Light'),
                selected: _intensity == 'light',
                onSelected: (_) {
                  setState(() {
                    _intensity = 'light';
                  });
                },
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: const Text('Balanced'),
                selected: _intensity == 'balanced',
                onSelected: (_) {
                  setState(() {
                    _intensity = 'balanced';
                  });
                },
              ),
              const SizedBox(width: 8),
              ChoiceChip(
                label: const Text('Aggressive'),
                selected: _intensity == 'aggressive',
                onSelected: (_) {
                  setState(() {
                    _intensity = 'aggressive';
                  });
                },
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: TextField(
                  controller: _jobDesc,
                  maxLines: 15,
                  decoration: const InputDecoration(
                    labelText: 'Job Description',
                    border: OutlineInputBorder(),
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: TextField(
                  controller: _resumeText,
                  maxLines: 15,
                  decoration: const InputDecoration(
                    labelText: 'Current Resume (Latex/Markdown) - Optional Override',
                    border: OutlineInputBorder(),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              FilledButton.icon(
                onPressed: _loading ? null : _tailor,
                icon: const Icon(Icons.auto_fix_high),
                label: const Text('Tailor Resume'),
              ),
              const SizedBox(width: 16),
              OutlinedButton.icon(
                onPressed: _downloadPdf,
                icon: const Icon(Icons.download),
                label: const Text('Download PDF'),
              ),
            ],
          ),
          if (_tailored.isNotEmpty) ...[
            const SizedBox(height: 24),
            const Text('Tailored Output:', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(border: Border.all(color: Colors.grey)),
              child: SelectableText(_tailored),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _pickAndOverlayPdf() async {
    final heading = _overlayHeading.text.trim();
    final subheading = _overlaySubheading.text.trim();
    if (heading.isEmpty) {
      showAppToast(context, 'Enter heading first', isError: true);
      return;
    }
    final uploadInput = html.FileUploadInputElement()..accept = '.pdf';
    uploadInput.click();
    uploadInput.onChange.listen((event) {
      final files = uploadInput.files;
      if (files == null || files.isEmpty) {
        showAppToast(context, 'No PDF selected', isError: true);
        return;
      }
      final file = files.first;
      final reader = html.FileReader();
      reader.onLoadEnd.listen((e) async {
        if (!mounted) return;
        final result = reader.result;
        Uint8List? bytes;
        if (result is Uint8List) {
          bytes = result;
        } else if (result is ByteBuffer) {
          bytes = Uint8List.view(result);
        } else if (result is List<int>) {
          bytes = Uint8List.fromList(result);
        }
        if (bytes == null || bytes.isEmpty) {
          showAppToast(context, 'Failed to read PDF data', isError: true);
          return;
        }
        setState(() => _overlayLoading = true);
        await _overlayPdf(bytes, file.name, heading, subheading);
        if (mounted) {
          setState(() => _overlayLoading = false);
        }
      });
      reader.readAsArrayBuffer(file);
    });
  }

  Future<void> _pickAndScrubResume() async {
    final uploadInput = html.FileUploadInputElement()..accept = '.pdf,.doc,.docx,.txt';
    uploadInput.click();
    uploadInput.onChange.listen((event) {
      final files = uploadInput.files;
      if (files == null || files.isEmpty) {
        showAppToast(context, 'No file selected', isError: true);
        return;
      }
      final file = files.first;
      final reader = html.FileReader();
      reader.onLoadEnd.listen((e) async {
        if (!mounted) return;
        final result = reader.result;
        Uint8List? bytes;
        if (result is Uint8List) {
          bytes = result;
        } else if (result is ByteBuffer) {
          bytes = Uint8List.view(result);
        } else if (result is List<int>) {
          bytes = Uint8List.fromList(result);
        }
        if (bytes == null || bytes.isEmpty) {
          showAppToast(context, 'Failed to read file data', isError: true);
          return;
        }
        setState(() => _scrubLoading = true);
        await _scrubResume(bytes, file.name);
        if (mounted) {
          setState(() => _scrubLoading = false);
        }
      });
      reader.readAsArrayBuffer(file);
    });
  }

  Future<void> _scrubResume(Uint8List bytes, String filename) async {
    try {
      final uri = Uri.parse('$apiBase/api/resume/scrub');
      final request = http.MultipartRequest('POST', uri);
      request.headers.addAll({'Authorization': _headers['Authorization'] ?? ''});
      request.files.add(http.MultipartFile.fromBytes('file', bytes, filename: filename));
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      if (!mounted) return;
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        setState(() {
          _profileOverride = (data['profileOverride'] as Map?)?.cast<String, dynamic>() ?? _profileOverride;
          _scrubKeywords = (data['keywords'] as List<dynamic>? ?? []).map((e) => e.toString()).toList();
          _scrubText = (data['rawText'] ?? '').toString();
        });
        _loadPresetsFromProfile();
        _syncProfileEditors();
        showAppToast(context, 'Base CV imported');
      } else {
        showAppToast(context, 'Scrub failed: ${response.statusCode}', isError: true);
      }
    } catch (e) {
      if (!mounted) return;
      showAppToast(context, 'Scrub error: $e', isError: true);
    }
  }

  Future<void> _overlayPdf(Uint8List bytes, String filename, String heading, String subheading) async {
    try {
      final uri = Uri.parse('$apiBase/api/resume/overlay');
      final request = http.MultipartRequest('POST', uri);
      request.headers.addAll(_headers);
      request.fields['heading'] = heading;
      if (subheading.isNotEmpty) {
        request.fields['subheading'] = subheading;
      }
      request.fields['wipeTopHeight'] = _wipeTopHeight.toStringAsFixed(0);
      if (_wipeTopHeight <= 0) {
        request.fields.remove('wipeTopHeight');
      }
      request.files.add(http.MultipartFile.fromBytes('file', bytes, filename: filename));
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final outName = data['filename'] as String? ?? '';
        if (outName.isEmpty) {
          showAppToast(context, 'Overlay failed: missing filename', isError: true);
          return;
        }
        await _downloadOverlayedPdf(outName);
        showAppToast(context, 'Overlayed CV ready');
      } else {
        showAppToast(context, 'Overlay failed: ${response.statusCode}', isError: true);
      }
    } catch (e) {
      showAppToast(context, 'Overlay error: $e', isError: true);
    }
  }

  Future<void> _downloadOverlayedPdf(String filename) async {
    try {
      final uri = Uri.parse('$apiBase/api/resume/download/$filename');
      final res = await http.get(uri, headers: _headers);
      if (res.statusCode == 200) {
        final blob = html.Blob([res.bodyBytes], 'application/pdf');
        final url = html.Url.createObjectUrlFromBlob(blob);
        html.AnchorElement(href: url)
          ..setAttribute('download', filename)
          ..click();
        html.Url.revokeObjectUrl(url);
      } else {
        showAppToast(context, 'Download failed: ${res.statusCode}', isError: true);
      }
    } catch (e) {
      showAppToast(context, 'Download error: $e', isError: true);
    }
  }
}

class _ReplacementEditor extends StatefulWidget {
  final List<MapEntry<String, String>> items;
  final ValueChanged<List<MapEntry<String, String>>> onChanged;

  const _ReplacementEditor({required this.items, required this.onChanged});

  @override
  State<_ReplacementEditor> createState() => _ReplacementEditorState();
}

class _ReplacementEditorState extends State<_ReplacementEditor> {
  final List<TextEditingController> _fromControllers = [];
  final List<TextEditingController> _toControllers = [];

  @override
  void initState() {
    super.initState();
    for (final e in widget.items) {
      _fromControllers.add(TextEditingController(text: e.key));
      _toControllers.add(TextEditingController(text: e.value));
    }
    if (widget.items.isEmpty) {
      _addRow();
    }
  }

  void _addRow() {
    setState(() {
      _fromControllers.add(TextEditingController());
      _toControllers.add(TextEditingController());
    });
  }

  void _removeRow(int index) {
    setState(() {
      _fromControllers.removeAt(index);
      _toControllers.removeAt(index);
      _notify();
    });
  }

  void _notify() {
    final items = <MapEntry<String, String>>[];
    for (var i = 0; i < _fromControllers.length; i++) {
      final from = _fromControllers[i].text.trim();
      final to = _toControllers[i].text.trim();
      if (from.isNotEmpty) {
        items.add(MapEntry(from, to));
      }
    }
    widget.onChanged(items);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (var i = 0; i < _fromControllers.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _fromControllers[i],
                    decoration: const InputDecoration(
                      labelText: 'From (e.g. Python)',
                    ),
                    onChanged: (_) => _notify(),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _toControllers[i],
                    decoration: const InputDecoration(
                      labelText: 'To (e.g. PHP)',
                    ),
                    onChanged: (_) => _notify(),
                  ),
                ),
                IconButton(
                  onPressed: _fromControllers.length > 1 ? () => _removeRow(i) : null,
                  icon: const Icon(Icons.delete_outline),
                ),
              ],
            ),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: _addRow,
            icon: const Icon(Icons.add),
            label: const Text('Add replacement'),
          ),
        ),
      ],
    );
  }
}
