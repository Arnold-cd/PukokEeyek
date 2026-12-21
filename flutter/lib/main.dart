import 'package:flutter/material.dart';

void main() => runApp(const PukokApp());

class PukokApp extends StatelessWidget {
  const PukokApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Pukok Eeyek',
      home: Scaffold(
        appBar: AppBar(title: const Text('Pukok Eeyek Script')),
        body: const Center(
          child: Text(
            '\uE03B\uE043\uE03C\uE03D\uE040\uE03E',
            style: TextStyle(fontFamily: 'PukokUnicode', fontSize: 36),
          ),
        ),
      ),
    );
  }
}
