import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../api/api.dart';
import '../../data/settings.dart';
import '../../data/support.dart';
import '../../theme/theme.dart';

/// The question bank in an AI app (docs/PLAN.md, decision 73), from Account: Ask
/// AI on a paper for everyone, and connecting Claude or ChatGPT to the MCP server
/// once. The website's /questions/ai says the same, with more help.
class StudyWithAiScreen extends ConsumerStatefulWidget {
  const StudyWithAiScreen({super.key});

  @override
  ConsumerState<StudyWithAiScreen> createState() => _StudyWithAiScreenState();
}

enum _App { claude, chatgpt, gemini }

const _testPrompt =
    'Find the Data Structures midterm papers on the DIU Question Bank';

class _Step {
  const _Step(
    this.title,
    this.body, {
    this.code,
    required this.action,
    required this.done,
    required this.run,
  });

  final String title;
  final String body;
  final String? code;
  final String action;
  final String done;

  /// Whether it worked: a step is ticked only then.
  final Future<bool> Function() run;
}

class _StudyWithAiScreenState extends ConsumerState<StudyWithAiScreen> {
  var _app = _App.claude;
  final _done = <int>{};

  String get _serverUrl => '$apiBaseUrl/mcp';

  @override
  void initState() {
    super.initState();
    // After the first frame: a provider can't change while the tree builds.
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => ref.read(studyWithAiSeenProvider.notifier).see(),
    );
  }

  void _say(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  Future<bool> _copy(String text, String message) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) _say(message);
    return true;
  }

  Future<bool> _open(String url) async {
    final opened = await openExternal(Uri.parse(url));
    if (!opened && mounted) _say("Couldn't open it. Try on the website.");
    return opened;
  }

  List<_Step> _steps() => switch (_app) {
    _App.claude => [
      _Step(
        'Copy the address',
        "It's what Claude connects to.",
        code: _serverUrl,
        action: 'Copy address',
        done: 'Copied',
        run: () => _copy(_serverUrl, 'Address copied'),
      ),
      _Step(
        'Add it in Claude',
        'Choose Add custom connector, name it DIU Question Bank, paste the '
            'address, then Add. No sign-in needed.',
        action: "Open Claude's connectors",
        done: 'Opened',
        run: () => _open('https://claude.ai/settings/connectors'),
      ),
      _Step(
        'Try it',
        'In a new chat, check the connector is on (+ › Connectors), then send:',
        code: _testPrompt,
        action: 'Copy and open Claude',
        done: 'Copied',
        run: () async {
          await Clipboard.setData(const ClipboardData(text: _testPrompt));
          return _open(
            'https://claude.ai/new?q=${Uri.encodeComponent(_testPrompt)}',
          );
        },
      ),
    ],
    _App.chatgpt => [
      _Step(
        'Copy the address',
        'ChatGPT needs it once, on its website.',
        code: _serverUrl,
        action: 'Copy address',
        done: 'Copied',
        run: () => _copy(_serverUrl, 'Address copied'),
      ),
      _Step(
        'Create the connector',
        'Turn on Developer mode (Apps & Connectors › Advanced settings), then '
            'Create: paste the address and choose No authentication.',
        action: 'Open chatgpt.com settings',
        done: 'Opened',
        run: () => _open('https://chatgpt.com/#settings/Connectors'),
      ),
      _Step(
        'Try it',
        'In a new chat, + › Developer mode, switch the connector on, and send:',
        code: _testPrompt,
        action: 'Copy and open ChatGPT',
        done: 'Copied',
        run: () async {
          await Clipboard.setData(const ClipboardData(text: _testPrompt));
          return _open(
            'https://chatgpt.com/?q=${Uri.encodeComponent(_testPrompt)}',
          );
        },
      ),
    ],
    _App.gemini => const [],
  };

  String get _note => switch (_app) {
    _App.claude => 'Free plans can add one connector. It works in the Claude app once added.',
    _App.chatgpt => 'Needs ChatGPT Plus or Pro, set up once on chatgpt.com.',
    _App.gemini => 'Not in the Gemini app yet.',
  };

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final steps = _steps();
    return Scaffold(
      appBar: AppBar(),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 32),
        children: [
          Text('Study with AI', style: expressive(38, color: scheme.onSurface)),
          const SizedBox(height: 8),
          Text(
            'Let your AI app read real DIU papers, then solve and explain them.',
            style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 15),
          ),
          const SizedBox(height: 20),
          _Callout(
            icon: Icons.auto_awesome_rounded,
            title: 'Quickest: Ask AI on any paper',
            body:
                'Open a paper and tap the sparkle at the top. Works with free '
                'ChatGPT and Gemini, no setup.',
            background: dark
                ? const Color(0xFF0B3D31)
                : const Color(0xFFB9F0E3),
            foreground: dark
                ? const Color(0xFFB9F0E3)
                : const Color(0xFF00201A),
          ),
          const SizedBox(height: 28),
          Text('Connect once', style: expressive(24, color: scheme.onSurface)),
          const SizedBox(height: 4),
          Text(
            'Then your AI can search every paper itself, in any chat.',
            style: TextStyle(color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 16),
          SegmentedButton<_App>(
            segments: const [
              ButtonSegment(value: _App.claude, label: Text('Claude')),
              ButtonSegment(value: _App.chatgpt, label: Text('ChatGPT')),
              ButtonSegment(value: _App.gemini, label: Text('Gemini')),
            ],
            selected: {_app},
            onSelectionChanged: (s) => setState(() {
              _app = s.single;
              _done.clear();
            }),
          ),
          const SizedBox(height: 8),
          Text(
            _note,
            style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 16),
          if (_app == _App.gemini)
            _Callout(
              icon: Icons.info_outline_rounded,
              title: "Gemini's app can't connect yet",
              body:
                  'Use Ask AI on a paper: it opens Gemini with your question '
                  'copied, ready to paste.',
              background: dark
                  ? const Color(0xFF4A3200)
                  : const Color(0xFFFFDDB3),
              foreground: dark
                  ? const Color(0xFFFFDDB3)
                  : const Color(0xFF2A1800),
            )
          else
            for (final (i, step) in steps.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _StepCard(
                  number: i + 1,
                  step: step,
                  done: _done.contains(i),
                  primary: i > 0,
                  onRun: () async {
                    final worked = await step.run();
                    if (worked && mounted) setState(() => _done.add(i));
                  },
                ),
              ),
          const SizedBox(height: 8),
          Center(
            child: TextButton.icon(
              onPressed: () =>
                  _open('$apiBaseUrl/questions/ai?app=${_app.name}'),
              icon: const Icon(Icons.open_in_new_rounded, size: 18),
              label: const Text('More help on the website'),
            ),
          ),
        ],
      ),
    );
  }
}

class _Callout extends StatelessWidget {
  const _Callout({
    required this.icon,
    required this.title,
    required this.body,
    required this.background,
    required this.foreground,
  });

  final IconData icon;
  final String title;
  final String body;
  final Color background;
  final Color foreground;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(24),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 14,
      children: [
        Icon(icon, color: foreground),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 2,
            children: [
              Text(
                title,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: foreground,
                ),
              ),
              Text(body, style: TextStyle(fontSize: 14, color: foreground)),
            ],
          ),
        ),
      ],
    ),
  );
}

class _StepCard extends StatelessWidget {
  const _StepCard({
    required this.number,
    required this.step,
    required this.done,
    required this.primary,
    required this.onRun,
  });

  final int number;
  final _Step step;
  final bool done;

  /// The step's button is the main action (the first, copying, is tonal).
  final bool primary;
  final VoidCallback onRun;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final label = Text(done ? step.done : step.action);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: scheme.surfaceContainer,
        borderRadius: BorderRadius.circular(24),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 10,
        children: [
          Row(
            spacing: 12,
            children: [
              CircleAvatar(
                radius: 16,
                backgroundColor: scheme.primary,
                foregroundColor: scheme.onPrimary,
                child: done
                    ? const Icon(Icons.check_rounded, size: 18)
                    : Text(
                        '$number',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
              ),
              Expanded(
                child: Text(
                  step.title,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 16,
                  ),
                ),
              ),
            ],
          ),
          Text(step.body, style: TextStyle(color: scheme.onSurfaceVariant)),
          if (step.code != null)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(12),
              ),
              child: SelectableText(
                step.code!,
                style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
              ),
            ),
          primary && !done
              ? FilledButton(onPressed: onRun, child: label)
              : FilledButton.tonal(onPressed: onRun, child: label),
        ],
      ),
    );
  }
}
