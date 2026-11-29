import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'app_harness.dart';
import 'auth_test.dart' show openAccount;
import 'fixtures.dart';
import 'question_screen_test.dart' show openQuestion;

/// What the app put on the clipboard.
List<String> recordClipboard(WidgetTester tester) {
  final copied = <String>[];
  tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
    SystemChannels.platform,
    (call) async {
      if (call.method == 'Clipboard.setData') {
        copied.add((call.arguments as Map)['text'] as String);
      }
      return null;
    },
  );
  return copied;
}

void main() {
  testWidgets('Ask AI copies the chosen question with the paper text', (
    tester,
  ) async {
    final copied = recordClipboard(tester);
    await openQuestion(
      tester,
      questionDetail([submission(1, text: '1. What is a stack?')]),
    );

    await tester.tap(find.byTooltip('Ask AI'));
    await tester.pumpAndSettle();
    expect(find.text('Ask AI about this paper'), findsOneWidget);

    await tester.tap(find.text('Practice questions'));
    await tester.pump();
    await tester.ensureVisible(find.text('Copy prompt'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Copy prompt'));
    await tester.pumpAndSettle();

    expect(copied, hasLength(1));
    expect(copied.single, startsWith('Make 5 new practice questions'));
    expect(copied.single, contains('Data Structures, Final, Fall 25'));
    expect(copied.single, endsWith('1. What is a stack?'));
    expect(find.text('Copied. Paste it into any AI app.'), findsOneWidget);
  });

  testWidgets('Account leads to Study with AI, marked new until opened', (
    tester,
  ) async {
    final copied = recordClipboard(tester);
    await pumpApp(tester);
    await openAccount(tester);
    expect(find.text('NEW'), findsOneWidget);

    await tester.tap(find.text('Study with AI'));
    await tester.pumpAndSettle();
    expect(find.text('Connect once'), findsOneWidget);

    await tester.tap(find.text('Gemini'));
    await tester.pumpAndSettle();
    expect(find.text("Gemini's app can't connect yet"), findsOneWidget);
    await tester.tap(find.text('Claude'));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Copy address'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Copy address'));
    await tester.pumpAndSettle();
    expect(copied, ['https://ourdiu.com/mcp']);
    expect(find.text('Address copied'), findsOneWidget);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('NEW'), findsNothing);
  });
}
