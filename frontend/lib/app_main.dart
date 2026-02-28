import 'package:flutter/material.dart';
import 'screens/home_shell.dart';

class JobCageAIApp extends StatelessWidget {
  const JobCageAIApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'JobCageAI',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal),
        useMaterial3: true,
      ),
      home: const HomeShell(),
    );
  }
}
