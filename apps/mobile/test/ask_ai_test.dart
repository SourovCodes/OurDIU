import 'package:flutter_test/flutter_test.dart';
import 'package:diuqbank/data/ask_ai.dart';

const paper = AskAiPaper(
  course: 'Data Structures',
  examType: 'Midterm',
  semester: 'Summer 24',
  department: 'CSE',
  url: 'https://ourdiu.com/questions/1?submission=2',
  text: '1. What is a stack?\n2. Define a queue.',
);

void main() {
  test('the prompt has the task, the paper and its text', () {
    final prompt = askAiPrompt(AskAiTask.solve, paper);
    expect(prompt.split('\n').first, startsWith('Solve every question'));
    expect(
      prompt,
      contains(
        'Paper: Data Structures, Midterm, Summer 24 (CSE), '
        'Daffodil International University',
      ),
    );
    expect(prompt, contains('Link: ${paper.url}'));
    expect(prompt, endsWith('2. Define a queue.'));
  });

  test('without text it asks for the PDF', () {
    const noText = AskAiPaper(
      course: 'Physics',
      examType: 'Quiz',
      semester: 'Fall 25',
      department: 'EEE',
      url: 'https://ourdiu.com/questions/3',
      text: null,
    );
    expect(
      askAiPrompt(AskAiTask.topics, noText),
      endsWith("I'll attach the paper's PDF."),
    );
  });

  test('short questions are filled in, long ones open an empty chat', () {
    final prompt = askAiPrompt(AskAiTask.solve, paper);
    final short = askAiUrl(AskAiApp.chatgpt, prompt);
    expect(short.prefilled, isTrue);
    expect(short.url.queryParameters['q'], prompt);

    final long = askAiUrl(AskAiApp.claude, 'x' * maxPrefillUrl);
    expect(long.prefilled, isFalse);
    expect(long.url.toString(), 'https://claude.ai/');
  });

  test('Gemini is opened, never filled in', () {
    final gemini = askAiUrl(AskAiApp.gemini, 'hi');
    expect(gemini.prefilled, isFalse);
    expect(gemini.url.toString(), 'https://gemini.google.com/app');
  });
}
