class Job {
  final String id;
  final String title;
  final String company;
  final String location;
  final String source;
  final String url;
  final String description;
  final bool remote;
  final double? score;
  final Map<String, dynamic>? components; // lexical, embedding
  final Map<String, dynamic>? ats; // coverage, skillsMatched
  final Map<String, dynamic>? explain; // matchedSkills, missingSkills, roleAlignment, locationWeight
  final Map<String, dynamic>? salary; // min, max, currency, period
  final double? freshness; // 0..1

  Job({
    required this.id,
    required this.title,
    required this.company,
    required this.location,
    required this.source,
    required this.url,
    required this.description,
    required this.remote,
    this.score,
    this.components,
    this.ats,
    this.explain,
    this.salary,
    this.freshness,
  });

  factory Job.fromJson(Map<String, dynamic> j) => Job(
        id: j['id']?.toString() ?? '',
        title: j['title'] ?? '',
        company: j['company'] ?? '',
        location: j['location'] ?? '',
        source: j['source'] ?? '',
        url: j['url'] ?? '',
        description: j['description'] ?? '',
        remote: j['remote'] == true,
        score: (j['score'] is num) ? (j['score'] as num).toDouble() : null,
        components: j['components'] as Map<String, dynamic>?,
        ats: j['ats'] as Map<String, dynamic>?,
        explain: j['explain'] as Map<String, dynamic>?,
        salary: j['salary'] as Map<String, dynamic>?,
        freshness: (j['freshness'] is num) ? (j['freshness'] as num).toDouble() : null,
      );
}
