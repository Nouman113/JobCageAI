import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';
import '../widgets/app_toast.dart';

class SettingsPage extends StatefulWidget {
  final String? token;
  final Function(String) onLogin;
  final VoidCallback onLogout;
  final Function(String) onVariantChanged;
  final String currentVariant;

  const SettingsPage({
    super.key,
    this.token,
    required this.onLogin,
    required this.onLogout,
    required this.onVariantChanged,
    required this.currentVariant,
  });

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  final TextEditingController _email = TextEditingController();
  final TextEditingController _password = TextEditingController();

  // Profile Controllers
  final TextEditingController _profileName = TextEditingController();
  final TextEditingController _profileEmail = TextEditingController();
  final TextEditingController _profilePhone = TextEditingController();
  final TextEditingController _skills = TextEditingController();
  final TextEditingController _summary = TextEditingController();

  // Complex Lists
  List<Map<String, String>> _experience = [];
  List<Map<String, String>> _education = [];
  List<Map<String, String>> _projects = [];

  // Resume Variants
  List<String> _variants = [];
  final TextEditingController _newVariantKey = TextEditingController();

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (widget.token != null) 'Authorization': 'Bearer ${widget.token}',
      };

  @override
  void initState() {
    super.initState();
    if (widget.token != null) {
      _loadProfile();
      _loadVariants();
    }
  }

  Future<void> _login() async {
    try {
      final url = Uri.parse('$apiBase/api/auth/login');
      final res = await http.post(url,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'email': _email.text, 'password': _password.text}));
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        widget.onLogin(data['token']);
        _loadProfile();
        _loadVariants();
        showAppToast(context, 'Logged in');
      } else {
        showAppToast(context, 'Login failed', isError: true);
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Error: $e', isError: true);
      }
    }
  }

  Future<void> _loadProfile() async {
    try {
      final url = Uri.parse('$apiBase/api/profile');
      final res = await http.get(url, headers: _headers);
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() {
          _profileName.text = data['name'] ?? '';
          _profileEmail.text = data['email'] ?? '';
          _profilePhone.text = data['phone'] ?? '';
          _skills.text = (data['skills'] as List<dynamic>? ?? []).join(', ');
          _summary.text = data['summary'] ?? '';

          _experience = (data['experience'] as List<dynamic>? ?? [])
              .map((e) => Map<String, String>.from(e))
              .toList();
          _education = (data['education'] as List<dynamic>? ?? [])
              .map((e) => Map<String, String>.from(e))
              .toList();
          _projects = (data['projects'] as List<dynamic>? ?? [])
              .map((e) => Map<String, String>.from(e))
              .toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _saveProfile() async {
    try {
      final url = Uri.parse('$apiBase/api/profile');
      final body = {
        'name': _profileName.text,
        'email': _profileEmail.text,
        'phone': _profilePhone.text,
        'skills': _skills.text.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList(),
        'summary': _summary.text,
        'experience': _experience,
        'education': _education,
        'projects': _projects,
      };
      final res = await http.post(url, headers: _headers, body: jsonEncode(body));
      if (!mounted) return;
      if (res.statusCode == 200) {
        showAppToast(context, 'Profile saved');
      }
    } catch (e) {
      if (mounted) {
        showAppToast(context, 'Error: $e', isError: true);
      }
    }
  }

  Future<void> _loadVariants() async {
    try {
      final url = Uri.parse('$apiBase/api/resume/variants');
      final res = await http.get(url, headers: _headers);
      if (!mounted) return;
      final list = (jsonDecode(res.body) as List<dynamic>).cast<String>();
      setState(() => _variants = list);
    } catch (_) {}
  }

  Future<void> _addVariant() async {
    final key = _newVariantKey.text.trim();
    if (key.isEmpty) return;
    try {
      final url = Uri.parse('$apiBase/api/resume/variants');
      final res = await http.post(url, headers: _headers, body: jsonEncode({'key': key, 'content': ''}));
      if (!mounted) return;
      if (res.statusCode == 200) {
        _newVariantKey.clear();
        _loadVariants();
        showAppToast(context, 'Variant added');
      }
    } catch (_) {}
  }

  void _editItem(
      List<Map<String, String>> list, int? index, List<String> fields, String title) async {
    final controllers = fields.map((_) => TextEditingController()).toList();
    if (index != null) {
      for (int i = 0; i < fields.length; i++) {
        controllers[i].text = list[index][fields[i]] ?? '';
      }
    }

    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(index == null ? 'Add $title' : 'Edit $title'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: List.generate(fields.length, (i) {
              return TextField(
                controller: controllers[i],
                decoration: InputDecoration(labelText: fields[i].toUpperCase()),
                maxLines: fields[i] == 'description' || fields[i] == 'summary' ? 3 : 1,
              );
            }),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(
            onPressed: () {
              final newItem = <String, String>{};
              for (int i = 0; i < fields.length; i++) {
                newItem[fields[i]] = controllers[i].text;
              }
              setState(() {
                if (index == null) {
                  list.add(newItem);
                } else {
                  list[index] = newItem;
                }
              });
              Navigator.pop(ctx);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String title, VoidCallback onAdd) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        IconButton(onPressed: onAdd, icon: const Icon(Icons.add_circle_outline)),
      ],
    );
  }

  Widget _buildListItem(
      List<Map<String, String>> list, int index, String titleKey, String subtitleKey) {
    final item = list[index];
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      child: ListTile(
        title: Text(item[titleKey] ?? ''),
        subtitle: Text(item[subtitleKey] ?? ''),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
                icon: const Icon(Icons.edit, size: 20),
                onPressed: () => _editItem(
                    list,
                    index,
                    list == _experience
                        ? ['title', 'company', 'dates', 'description']
                        : list == _education
                            ? ['degree', 'school', 'year']
                            : ['name', 'link', 'description'],
                    list == _experience
                        ? 'Experience'
                        : list == _education
                            ? 'Education'
                            : 'Project')),
            IconButton(
              icon: const Icon(Icons.delete, size: 20, color: Colors.red),
              onPressed: () => setState(() => list.removeAt(index)),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.token == null) {
      return Center(
        child: Card(
          margin: const EdgeInsets.all(20),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Login', style: TextStyle(fontSize: 20)),
                TextField(controller: _email, decoration: const InputDecoration(labelText: 'Email')),
                TextField(
                    controller: _password,
                    decoration: const InputDecoration(labelText: 'Password'),
                    obscureText: true),
                const SizedBox(height: 20),
                FilledButton(onPressed: _login, child: const Text('Login')),
              ],
            ),
          ),
        ),
      );
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Settings & Profile',
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
              OutlinedButton(onPressed: widget.onLogout, child: const Text('Logout')),
            ],
          ),
          const SizedBox(height: 20),
          
          // Basic Info
          const Text('Basic Info', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          TextField(controller: _profileName, decoration: const InputDecoration(labelText: 'Name')),
          TextField(controller: _profileEmail, decoration: const InputDecoration(labelText: 'Email')),
          TextField(controller: _profilePhone, decoration: const InputDecoration(labelText: 'Phone')),
          TextField(
              controller: _skills,
              decoration: const InputDecoration(labelText: 'Skills (comma separated)')),
          TextField(
              controller: _summary,
              decoration: const InputDecoration(labelText: 'Summary'),
              maxLines: 3),
          const SizedBox(height: 20),

          // Experience
          _buildSectionHeader('Experience',
              () => _editItem(_experience, null, ['title', 'company', 'dates', 'description'], 'Experience')),
          ..._experience.asMap().entries.map((e) => _buildListItem(_experience, e.key, 'title', 'company')),
          const SizedBox(height: 20),

          // Education
          _buildSectionHeader('Education',
              () => _editItem(_education, null, ['degree', 'school', 'year'], 'Education')),
          ..._education.asMap().entries.map((e) => _buildListItem(_education, e.key, 'school', 'degree')),
          const SizedBox(height: 20),

          // Projects
          _buildSectionHeader('Projects',
              () => _editItem(_projects, null, ['name', 'link', 'description'], 'Project')),
          ..._projects.asMap().entries.map((e) => _buildListItem(_projects, e.key, 'name', 'description')),
          const SizedBox(height: 20),

          SizedBox(
            width: double.infinity,
            child: FilledButton(onPressed: _saveProfile, child: const Text('Save Profile')),
          ),
          
          const Divider(height: 48),
          
          // Resume Variants
          const Text('Resume Variants', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            children: _variants.map((v) {
              final isSelected = v == widget.currentVariant;
              return FilterChip(
                selected: isSelected,
                label: Text(v),
                onSelected: (_) => widget.onVariantChanged(v),
              );
            }).toList(),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              SizedBox(
                width: 200,
                child: TextField(
                    controller: _newVariantKey,
                    decoration: const InputDecoration(labelText: 'New Variant Key')),
              ),
              const SizedBox(width: 8),
              IconButton(onPressed: _addVariant, icon: const Icon(Icons.add_circle_outline)),
            ],
          )
        ],
      ),
    );
  }
}
