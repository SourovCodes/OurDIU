import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/analytics.dart';
import '../../data/ask_ai.dart';
import '../../theme/theme.dart';

/// Each app's mark: its initial on a colour, not its logo.
const _appColor = {
  AskAiApp.chatgpt: Color(0xFF0F7A5F),
  AskAiApp.gemini: Color(0xFF2F62D6),
  AskAiApp.claude: Color(0xFFB4552F),
};

/// "Ask AI about this paper": what to ask, then one tap on an app copies the
/// question (with the paper's text) and opens it, filled in when the address
/// allows (data/ask_ai.dart). [onSendPdf] shares the PDF instead, for figures.
Future<void> showAskAiSheet(
  BuildContext context, {
  required AskAiPaper paper,
  required Future<void> Function() onSendPdf,
}) => showModalBottomSheet<void>(
  context: context,
  showDragHandle: true,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (_) => _AskAiSheet(paper: paper, onSendPdf: onSendPdf),
);

class _AskAiSheet extends StatefulWidget {
  const _AskAiSheet({required this.paper, required this.onSendPdf});

  final AskAiPaper paper;
  final Future<void> Function() onSendPdf;

  @override
  State<_AskAiSheet> createState() => _AskAiSheetState();
}

class _AskAiSheetState extends State<_AskAiSheet> {
  var _task = AskAiTask.solve;

  String get _prompt => askAiPrompt(_task, widget.paper);

  void _done(String message) {
    final messenger = ScaffoldMessenger.of(context);
    Navigator.of(context).pop();
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _open(AskAiApp app) async {
    final prompt = _prompt;
    final (:url, :prefilled) = askAiUrl(app, prompt);
    await Clipboard.setData(ClipboardData(text: prompt));
    analytics.askAi(app.name.toLowerCase());
    final opened = await launchUrl(url, mode: LaunchMode.externalApplication);
    if (!mounted) return;
    _done(
      !opened
          ? "Couldn't open ${app.name}. The question is copied: paste it there."
          : prefilled
          ? 'Opened ${app.name}. The question is copied too.'
          : 'Copied. Paste it into ${app.name} and send.',
    );
  }

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: _prompt));
    analytics.askAi('copy');
    if (mounted) _done('Copied. Paste it into any AI app.');
  }

  void _sendPdf() {
    Navigator.of(context).pop();
    unawaited(widget.onSendPdf());
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final hasText = widget.paper.text?.trim().isNotEmpty ?? false;
    const apps = AskAiApp.values;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 2,
              children: [
                Text(
                  'Ask AI about this paper',
                  style: expressive(24, color: scheme.onSurface),
                ),
                Text(
                  'Pick what you need, then tap an app. No setup.',
                  style: TextStyle(color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          // Wrapped, not scrolled sideways, so every choice is in sight.
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final task in AskAiTask.values)
                FilterChip(
                  label: Text(task.label),
                  selected: task == _task,
                  onSelected: (_) => setState(() => _task = task),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Column(
            spacing: 2,
            children: [
              for (final (i, app) in apps.indexed)
                Material(
                  color: scheme.surfaceContainerLowest,
                  borderRadius: BorderRadius.vertical(
                    top: Radius.circular(i == 0 ? 20 : 4),
                    bottom: Radius.circular(i == apps.length - 1 ? 20 : 4),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: ListTile(
                    minTileHeight: 68,
                    leading: Container(
                      width: 40,
                      height: 40,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: _appColor[app],
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        app.name[0],
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                          fontSize: 17,
                        ),
                      ),
                    ),
                    title: Text(
                      app.name,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(
                      app.prefill != null
                          ? 'Opens with your question filled in'
                          : 'Opens the app; paste to send',
                    ),
                    trailing: Icon(
                      Icons.open_in_new_rounded,
                      size: 20,
                      color: scheme.onSurfaceVariant,
                    ),
                    onTap: () => _open(app),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            spacing: 8,
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _copy,
                  icon: const Icon(Icons.copy_rounded),
                  label: const Text('Copy prompt'),
                ),
              ),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _sendPdf,
                  icon: const Icon(Icons.picture_as_pdf_outlined),
                  label: const Text('Send PDF'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Text(
              hasText
                  ? "The question goes with the paper's text, and it's copied "
                        'too: paste it if the app opens empty. For figures '
                        'and circuits, send the PDF.'
                  : "This paper's text isn't ready yet: send the PDF to the "
                        'app, then paste the question with it.',
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ),
        ],
      ),
    );
  }
}
