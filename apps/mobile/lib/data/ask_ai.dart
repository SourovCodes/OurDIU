/// "Ask AI" on a paper (docs/PLAN.md, decision 73): a ready question with the
/// paper's text, copied and opened in an AI app, no setup. The website has the
/// same tasks and wording (`apps/web/app/lib/ask-ai.ts`); change both together.
library;

enum AskAiTask {
  solve(
    'Solve it',
    'Solve every question in this exam paper step by step. Keep the question '
        'numbers, show the working, and give the final answer for each part.',
  ),
  explain(
    'Explain it',
    'Explain what each question in this exam paper is asking and which concept '
        'it tests, in simple words. Give hints, not full solutions.',
  ),
  practice(
    'Practice questions',
    'Make 5 new practice questions in the same style and difficulty as this '
        'exam paper, with the answers at the end.',
  ),
  topics(
    'Topics to study',
    'List the topics this exam paper tests, with the marks for each, most marks '
        'first, and what to study for each one.',
  );

  const AskAiTask(this.label, this.instruction);

  final String label;
  final String instruction;
}

enum AskAiApp {
  chatgpt('ChatGPT', prefill: 'https://chatgpt.com/?q='),
  gemini('Gemini', open: 'https://gemini.google.com/app'),
  claude('Claude', prefill: 'https://claude.ai/new?q=');

  const AskAiApp(this.name, {this.prefill, this.open});

  final String name;

  /// An address that takes the question in `q`, if the app has one.
  final String? prefill;

  /// Where to go otherwise.
  final String? open;
}

/// Longest address to open with the question filled in; past it the chat opens
/// empty and the student pastes (the question is always copied).
const maxPrefillUrl = 7500;

class AskAiPaper {
  const AskAiPaper({
    required this.course,
    required this.examType,
    required this.semester,
    required this.department,
    required this.url,
    required this.text,
  });

  final String course;
  final String examType;
  final String semester;
  final String department;

  /// The paper's page on the website.
  final String url;

  /// Its text read from the PDF, or null while it's still to be read.
  final String? text;
}

String askAiPrompt(AskAiTask task, AskAiPaper paper) {
  final text = paper.text?.trim();
  return [
    task.instruction,
    '',
    'Paper: ${paper.course}, ${paper.examType}, ${paper.semester} '
        '(${paper.department}), Daffodil International University',
    'Link: ${paper.url}',
    '',
    if (text != null && text.isNotEmpty) ...[
      'Paper text (read from the PDF, so it may have small mistakes):',
      '',
      text,
    ] else
      "I'll attach the paper's PDF.",
  ].join('\n');
}

/// Where to send the student, and whether the question is filled in there.
({Uri url, bool prefilled}) askAiUrl(AskAiApp app, String prompt) {
  final prefill = app.prefill;
  if (prefill != null) {
    // Encoded as the website does (encodeURIComponent), so both make one address.
    final url = prefill + Uri.encodeComponent(prompt);
    if (url.length <= maxPrefillUrl) {
      return (url: Uri.parse(url), prefilled: true);
    }
    final site = Uri.parse(prefill);
    return (
      url: Uri(scheme: site.scheme, host: site.host, path: '/'),
      prefilled: false,
    );
  }
  return (url: Uri.parse(app.open!), prefilled: false);
}
