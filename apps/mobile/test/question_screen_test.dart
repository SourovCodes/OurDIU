import 'dart:async';
import 'dart:convert';

import 'package:diuqbank/api/generated/export.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'app_harness.dart';
import 'fixtures.dart';

Future<FakeViewCounter> openQuestion(
  WidgetTester tester,
  QuestionDetail detail,
) async {
  final counter = await pumpApp(tester, questions: (_) async => detail);
  await scrollTo(tester, find.text('Structured Programming'));
  await tester.tap(find.text('Structured Programming'));
  await tester.pumpAndSettle();
  return counter;
}

Future<FakeViewCounter> openCourse(WidgetTester tester) async {
  final counter = await pumpApp(
    tester,
    questions: (id) async => questionDetail([submission(id)], id: id),
  );
  for (final label in ['Browse', 'CSE', 'Mathematics I']) {
    await tester.tap(find.text(label));
    await tester.pumpAndSettle();
  }
  return counter;
}

Finder pdf(int id) => find.text('PDF https://files.example/$id.pdf');

Future<void> swipe(WidgetTester tester, int from, double dx, int to) async {
  await tester.drag(pdf(from), Offset(dx, 0));
  await tester.pumpAndSettle();
  expect(pdf(to).hitTestable(), findsOneWidget);
}

void main() {
  testWidgets('the title and Back button stay in place as the paper loads', (
    tester,
  ) async {
    final loading = Completer<QuestionDetail>();
    await pumpApp(tester, questions: (_) => loading.future);
    await scrollTo(tester, find.text('Structured Programming'));
    await tester.tap(find.text('Structured Programming'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    final back = tester.getCenter(find.byType(BackButton));
    final title = tester.getTopLeft(find.text('Structured Programming'));
    loading.complete(questionDetail([submission(1)]));
    await tester.pumpAndSettle();
    expect(tester.getCenter(find.byType(BackButton)), back);
    expect(tester.getTopLeft(find.text('Data Structures')), title);
  });

  testWidgets('reader follows a drag and counts a page only after settling', (
    tester,
  ) async {
    final counter = await openCourse(tester);
    await tester.tap(find.text('Midterm'));
    await tester.pumpAndSettle();
    final center = tester.getCenter(pdf(2));
    final width = tester.getSize(find.byType(PageView)).width;
    final gesture = await tester.startGesture(center);
    await gesture.moveBy(const Offset(-80, 0));
    await tester.pump();
    expect(tester.getCenter(pdf(2)).dx, closeTo(center.dx - 80, 1));
    expect(tester.getCenter(pdf(4)).dx, closeTo(center.dx + width - 80, 1));
    await gesture.cancel();
    await tester.pumpAndSettle();
    expect(tester.getCenter(pdf(2)), center);
    expect(counter.views, ['question 2', 'paper 2']);

    await tester.drag(pdf(2), const Offset(-200, 0));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    expect(
      tester.getCenter(pdf(4)).dx,
      inExclusiveRange(center.dx, center.dx + width - 200),
    );
    expect(counter.views, ['question 2', 'paper 2']);
    await tester.pumpAndSettle();
    expect(tester.getCenter(pdf(4)), center);
    expect(counter.views, ['question 2', 'paper 2', 'question 4', 'paper 4']);
  });

  testWidgets('accepts a second short flick while the first slide is moving', (
    tester,
  ) async {
    await openCourse(tester);
    await tester.tap(find.text('Quiz'));
    await tester.pumpAndSettle();
    final center = tester.getCenter(pdf(3));

    Future<void> flick() async {
      final gesture = await tester.startGesture(center);
      await gesture.moveBy(
        const Offset(-36, 0),
        timeStamp: const Duration(milliseconds: 30),
      );
      await gesture.up(timeStamp: const Duration(milliseconds: 40));
    }

    await flick();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 32));
    await flick();
    await tester.pumpAndSettle();

    expect(pdf(4).hitTestable(), findsOneWidget);
  });

  testWidgets('swipes in displayed order and returns directly to the course', (
    tester,
  ) async {
    await openCourse(tester);
    await tester.tap(find.text('Midterm'));
    await tester.pumpAndSettle();
    await swipe(tester, 2, -160, 4);
    await swipe(tester, 4, 160, 2);
    await swipe(tester, 2, 160, 3);
    await swipe(tester, 3, 160, 3);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('All  4'), findsOneWidget);
  });

  testWidgets(
    'swipes only through filtered exams and ignores vertical drags and pinches',
    (tester) async {
      await openCourse(tester);
      await tester.tap(find.text('Final  2'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Final').last);
      await tester.pumpAndSettle();
      await swipe(tester, 1, -160, 1);
      await tester.drag(pdf(1), const Offset(80, -160));
      await tester.pumpAndSettle();
      final center = tester.getCenter(pdf(1));
      final first = await tester.startGesture(center);
      final second = await tester.startGesture(center - const Offset(40, 0));
      await first.moveBy(const Offset(130, 0));
      await second.up();
      await first.up();
      await tester.pumpAndSettle();
      await swipe(tester, 1, 160, 4);
      await swipe(tester, 4, -160, 1);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Midterm'), findsNothing);
      expect(find.text('Final'), findsNWidgets(2));
    },
  );

  testWidgets('opens the top-ranked published paper and counts the views', (
    tester,
  ) async {
    final counter = await openQuestion(
      tester,
      questionDetail([
        submission(5, status: SubmissionStatus.pendingReview),
        submission(1, batch: '61'),
        submission(2, uploader: uploader('Jane')),
      ]),
    );

    expect(find.text('Data Structures'), findsOneWidget);
    expect(find.text('CSE · Final · Fall 25'), findsOneWidget);
    expect(find.text('PDF https://files.example/1.pdf'), findsOneWidget);
    expect(find.text('Batch 61'), findsOneWidget);
    expect(find.text('Paper 1 of 2 · change'), findsOneWidget);
    expect(counter.views, ['question 7', 'paper 1']);
  });

  testWidgets('switches papers from the sheet and counts each once', (
    tester,
  ) async {
    final counter = await openQuestion(
      tester,
      questionDetail([
        submission(1, batch: '61'),
        submission(2, uploader: uploader('Jane')),
      ]),
    );

    await tester.tap(find.text('Paper 1 of 2 · change'));
    await tester.pumpAndSettle();
    expect(find.text('2 copies of this exam'), findsOneWidget);
    await tester.tap(find.text('By Jane'));
    await tester.pumpAndSettle();
    expect(find.text('PDF https://files.example/2.pdf'), findsOneWidget);
    expect(find.text('Paper 2 of 2 · change'), findsOneWidget);

    await tester.tap(find.text('Paper 2 of 2 · change'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Batch 61').last);
    await tester.pumpAndSettle();
    expect(counter.views, ['question 7', 'paper 1', 'paper 2']);
  });

  testWidgets('a tap on the page hides the bars', (tester) async {
    await openQuestion(tester, questionDetail([submission(1)]));
    final bar = find.byType(AnimatedSlide).first;
    expect(tester.widget<AnimatedSlide>(bar).offset, Offset.zero);

    await tester.tap(find.text('PDF https://files.example/1.pdf'));
    await tester.pumpAndSettle();
    expect(tester.widget<AnimatedSlide>(bar).offset, isNot(Offset.zero));
  });

  testWidgets('explains when no paper is published yet', (tester) async {
    final counter = await openQuestion(
      tester,
      questionDetail([
        submission(5, status: SubmissionStatus.pendingReview),
      ], pendingReview: 1),
    );

    expect(find.text('No published paper yet'), findsOneWidget);
    expect(
      find.textContaining('1 submission is waiting for review'),
      findsOneWidget,
    );
    expect(find.byTooltip('Share or save to Files'), findsNothing);
    expect(counter.views, ['question 7']);
  });

  test('reads papers whose uploader deleted their account', () {
    // Through JSON text, the way it arrives from the API.
    final json = jsonDecode(
      jsonEncode(questionDetail([submission(1)])),
    ) as Map<String, Object?>;
    ((json['submissions']! as List).single as Map)['uploader'] = null;

    final question = QuestionDetail.fromJson(json);
    expect(question.submissions.single.uploader, isNull);
  });
}
