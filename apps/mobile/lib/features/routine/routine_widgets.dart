import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../api/api.dart';
import '../../api/generated/export.dart';
import '../../data/format.dart';
import '../../data/routine.dart';
import '../../theme/exam_shape.dart';
import '../../theme/theme.dart';
import '../questions/paper_actions.dart';
import 'teacher_sheet.dart';

/// The time in Dhaka, ticking every 15 seconds so "Now" and "Next" stay true.
final dhakaClockProvider = StreamProvider<DhakaNow>((ref) async* {
  yield dhakaNow();
  yield* Stream.periodic(const Duration(seconds: 15), (_) => dhakaNow());
});

/// The current time for a screen: the clock's, or a fresh reading before its
/// first tick.
DhakaNow watchNow(WidgetRef ref) =>
    ref.watch(dhakaClockProvider).value ?? dhakaNow();

String _wait(int minutes) {
  if (minutes < 60) return '$minutes min';
  final h = minutes ~/ 60;
  final m = minutes % 60;
  return m == 0 ? '$h h' : '$h h $m min';
}

class _Tag extends StatelessWidget {
  const _Tag(this.label, {required this.background, required this.foreground});

  final String label;
  final Color background;
  final Color foreground;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(6),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      child: Text(
        label.toUpperCase(),
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.4,
          color: foreground,
        ),
      ),
    ),
  );
}

/// "LAB" or "LAB · 67_B1", in the lab colours.
class LabTag extends StatelessWidget {
  const LabTag({super.key, required this.section, this.group});

  final String section;
  final String? group;

  @override
  Widget build(BuildContext context) {
    final (container, content) = examColors(context, ExamKind.lab);
    return _Tag(
      group == null ? 'Lab' : 'Lab · ${groupLabel(section, group!)}',
      background: container,
      foreground: content,
    );
  }
}

/// Room and teacher of a class, with the course code when a title leads.
class ClassPlace extends StatelessWidget {
  const ClassPlace(this.c, {super.key, this.color});

  final RoutineClass c;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.bodyMedium?.copyWith(
      color: color ?? Theme.of(context).colorScheme.onSurfaceVariant,
    );
    Widget item(IconData icon, String text, String label) => Semantics(
      label: '$label $text',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: 4,
        children: [
          Icon(icon, size: 15, color: style?.color),
          Text(text, style: style),
        ],
      ),
    );
    return Wrap(
      spacing: 12,
      runSpacing: 2,
      children: [
        if (c.course.title != null) Text(c.course.code, style: style),
        item(Icons.place_outlined, c.room, 'Room'),
        if (c.teacher case final t?)
          item(Icons.person_outline_rounded, t.name ?? t.initials, 'Teacher'),
        if (c case AttendedClass(:final sections))
          item(Icons.groups_outlined, attendingLabel(sections), 'Sections'),
      ],
    );
  }
}

/// One class in a day's list, with "Now" and "Next" on today's. Its time is
/// beside it, in the day's time rail.
class ClassTile extends StatelessWidget {
  const ClassTile({
    super.key,
    required this.c,
    required this.section,
    required this.department,
    this.state,
    this.isNext = false,
    this.now,
  });

  final RoutineClass c;
  final String section;
  final RoutineDepartmentSlug department;
  final ClassState? state;
  final bool isNext;
  final DhakaNow? now;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final on = state == ClassState.now;
    final foreground = on ? scheme.onPrimaryContainer : scheme.onSurface;
    final muted = on
        ? scheme.onPrimaryContainer.withValues(alpha: 0.85)
        : scheme.onSurfaceVariant;
    final left = now == null
        ? null
        : on
        ? minutesOf(c.end) - now!.minutes
        : isNext
        ? minutesOf(c.start) - now!.minutes
        : null;
    final tags = on || isNext || isLab(c);
    return Opacity(
      opacity: state == ClassState.over ? 0.55 : 1,
      child: Material(
        color: on ? scheme.primaryContainer : scheme.surfaceContainer,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        clipBehavior: Clip.antiAlias,
        // Its details: the room, and the teacher with how to reach them.
        child: InkWell(
          onTap: () => showClassSheet(
            context,
            c: c,
            section: section,
            department: department,
          ),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 6,
              children: [
                if (tags)
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if (on)
                        _Tag(
                          'Now',
                          background: scheme.primary,
                          foreground: scheme.onPrimary,
                        )
                      else if (isNext)
                        _Tag(
                          'Next',
                          background: scheme.surfaceContainerHighest,
                          foreground: scheme.onSurface,
                        ),
                      if (left != null)
                        Text(
                          on ? '$left min left' : 'in ${_wait(left)}',
                          style: Theme.of(context).textTheme.bodyMedium
                              ?.copyWith(
                                color: foreground,
                                fontWeight: FontWeight.w600,
                              ),
                        ),
                      if (isLab(c)) LabTag(section: section, group: c.labGroup),
                    ],
                  ),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 8,
                  children: [
                    Expanded(
                      child: Semantics(
                        label:
                            '${c.course.title ?? c.course.code}, ${timeRange(c.start, c.end)}',
                        excludeSemantics: true,
                        child: Text(
                          c.course.title ?? c.course.code,
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(
                                fontWeight: FontWeight.w700,
                                color: foreground,
                              ),
                        ),
                      ),
                    ),
                    Icon(
                      Icons.chevron_right_rounded,
                      size: 20,
                      color: muted.withValues(alpha: 0.6),
                    ),
                  ],
                ),
                ClassPlace(c, color: muted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "1 h 30 min" for a break between classes.
String _breakLength(int minutes) => _wait(minutes);

/// "13:00" for minutes since midnight.
String _hhmm(int minutes) =>
    '${(minutes ~/ 60).toString().padLeft(2, '0')}:${(minutes % 60).toString().padLeft(2, '0')}';

/// A day's classes down a time rail (each class's start and end beside its
/// card), with the breaks between them; "Now" and "Next" marked when [now] is
/// given (the day is today).
class DayClasses extends StatelessWidget {
  const DayClasses({
    super.key,
    required this.classes,
    required this.section,
    required this.department,
    this.now,
  });

  final List<RoutineClass> classes;
  final String section;
  final RoutineDepartmentSlug department;
  final DhakaNow? now;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    // Wide enough for "11:30 am" at the reader's text size.
    final rail = MediaQuery.textScalerOf(context).scale(58);
    final next = now == null
        ? -1
        : classes.indexWhere((c) => classState(c, now!) == ClassState.later);
    final children = <Widget>[];
    // A break runs from the latest end so far to the next start: classes at the
    // same time (both lab groups, a retake's courses) leave none.
    var latestEnd = -1;
    for (final (i, c) in classes.indexed) {
      final start = minutesOf(c.start);
      if (latestEnd >= 0 && start > latestEnd) {
        children.add(
          Padding(
            padding: EdgeInsets.only(left: rail + 10),
            child: _Break(from: latestEnd, to: start),
          ),
        );
      }
      latestEnd = latestEnd > minutesOf(c.end) ? latestEnd : minutesOf(c.end);
      children.add(
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [
              ExcludeSemantics(
                child: SizedBox(
                  width: rail,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          clockTime(c.start),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Expanded(
                          child: Container(
                            width: 2,
                            margin: const EdgeInsets.symmetric(
                              vertical: 6,
                              horizontal: 4,
                            ),
                            decoration: BoxDecoration(
                              color: scheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                        Text(
                          clockTime(c.end),
                          style: TextStyle(
                            fontSize: 12,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              Expanded(
                child: ClassTile(
                  c: c,
                  section: section,
                  department: department,
                  state: now == null ? null : classState(c, now!),
                  isNext: i == next,
                  now: now,
                ),
              ),
            ],
          ),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: children,
    );
  }
}

/// The time between two classes, dashed.
class _Break extends StatelessWidget {
  const _Break({required this.from, required this.to});

  final int from;
  final int to;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final style = TextStyle(color: scheme.onSurfaceVariant, fontSize: 13);
    return CustomPaint(
      painter: _DashedBorder(scheme.outlineVariant),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(
          spacing: 8,
          children: [
            Icon(
              Icons.coffee_outlined,
              size: 16,
              color: scheme.onSurfaceVariant,
            ),
            Expanded(
              child: Text(
                'Break, ${timeRange(_hhmm(from), _hhmm(to))}',
                style: style,
              ),
            ),
            Text(
              _breakLength(to - from),
              style: style.copyWith(fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

class _DashedBorder extends CustomPainter {
  _DashedBorder(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    final path = Path()
      ..addRRect(
        RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(18)),
      );
    for (final metric in path.computeMetrics()) {
      for (var d = 0.0; d < metric.length; d += 9) {
        canvas.drawPath(metric.extractPath(d, d + 5), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorder old) => old.color != color;
}

/// The one thing to know now, as a tile in the space's colour: the class you're
/// in or the next one today (from [todayPlan]), else "Done for today" or "No
/// classes today". What comes after is the list under it, never repeated here.
class TodayCard extends StatelessWidget {
  const TodayCard({
    super.key,
    required this.plan,
    required this.section,
    required this.now,
  });

  final TodayPlan plan;
  final String section;
  final DhakaNow now;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final on = scheme.onPrimaryContainer;
    final muted = on.withValues(alpha: 0.85);
    final focus = plan.focus;
    final eyebrow = switch (focus) {
      (c: final c, on: true) => 'Now · until ${clockTime(c.end)}',
      (c: final c, on: false) =>
        'Next · in ${_wait(minutesOf(c.start) - now.minutes)}',
      null => null,
    };
    final headline = focus != null
        ? focus.c.course.title ?? focus.c.course.code
        : plan.done == true
        ? 'Done for today'
        : 'No classes today';

    return ClipRRect(
      borderRadius: BorderRadius.circular(28),
      child: ColoredBox(
        color: scheme.primaryContainer,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 120),
          child: Stack(
            children: [
              Positioned(
                right: -36,
                bottom: -48,
                child: Transform.rotate(
                  angle: 0.2,
                  child: ExamShape(
                    ExamKind.midterm,
                    color: scheme.primary.withValues(alpha: 0.15),
                    size: 180,
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(22, 20, 22, 22),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 10,
                  children: [
                    if (eyebrow != null)
                      Text(
                        eyebrow,
                        style: Theme.of(context).textTheme.labelLarge?.copyWith(
                          color: muted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    Text(
                      headline,
                      style: expressive(30, color: on).copyWith(height: 1.08),
                    ),
                    if (focus != null)
                      Wrap(
                        spacing: 10,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            focus.on
                                ? '${minutesOf(focus.c.end) - now.minutes} min left'
                                : timeRange(focus.c.start, focus.c.end),
                            style: TextStyle(
                              color: on,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          if (isLab(focus.c))
                            LabTag(section: section, group: focus.c.labGroup),
                          ClassPlace(focus.c, color: muted),
                        ],
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The week's days as chips with this week's dates; a dot marks days with
/// classes.
class DayStrip extends StatelessWidget {
  const DayStrip({
    super.key,
    required this.days,
    required this.selected,
    required this.today,
    required this.dates,
    required this.hasClasses,
    required this.onSelect,
  });

  final List<RoutineDay> days;
  final RoutineDay selected;
  final RoutineDay? today;
  final Map<RoutineDay, DateTime> dates;
  final bool Function(RoutineDay day) hasClasses;
  final ValueChanged<RoutineDay> onSelect;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Row(
      spacing: 6,
      children: [
        for (final day in days)
          Expanded(
            child: Semantics(
              selected: day == selected,
              button: true,
              label:
                  '${dayName(day)}${day == today ? ', today' : ''}${hasClasses(day) ? '' : ', no classes'}',
              excludeSemantics: true,
              child: Material(
                color: day == selected
                    ? scheme.primary
                    : scheme.surfaceContainer,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: day == today && day != selected
                      ? BorderSide(color: scheme.primary, width: 2)
                      : BorderSide.none,
                ),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => onSelect(day),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Column(
                      spacing: 2,
                      children: [
                        Text(
                          shortDayName(day),
                          style: TextStyle(
                            fontSize: 12,
                            color: day == selected
                                ? scheme.onPrimary
                                : scheme.onSurfaceVariant,
                          ),
                        ),
                        Text(
                          '${dates[day]?.day ?? ''}',
                          style: expressive(
                            18,
                            width: 110,
                            weight: 760,
                            color: day == selected
                                ? scheme.onPrimary
                                : scheme.onSurface,
                          ),
                        ),
                        Container(
                          width: 5,
                          height: 5,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: hasClasses(day)
                                ? (day == selected
                                      ? scheme.onPrimary
                                      : scheme.onSurfaceVariant)
                                : Colors.transparent,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// A week (a section's, a lab group's or a teacher's), a day at a time (Day:
/// the day strip over the chosen day's classes, opening on today, or on the
/// next class's day once today's are over) or whole (Week: each day's classes
/// as short rows).
class RoutineWeek extends ConsumerStatefulWidget {
  const RoutineWeek({
    super.key,
    required this.classes,
    required this.section,
    required this.department,
    this.dayKey = '',
  });

  final List<RoutineClass> classes;

  /// The section's name, for lab groups' labels; "" in a teacher's week.
  final String section;
  final RoutineDepartmentSlug department;

  /// Which week it is (a lab group, say): a new one opens on its own day
  /// again, while Day or Week stays as picked.
  final String dayKey;

  @override
  ConsumerState<RoutineWeek> createState() => _RoutineWeekState();
}

enum _View { day, week }

class _RoutineWeekState extends ConsumerState<RoutineWeek> {
  RoutineDay? _picked;
  var _view = _View.day;

  @override
  void didUpdateWidget(RoutineWeek old) {
    super.didUpdateWidget(old);
    if (old.dayKey != widget.dayKey) _picked = null;
  }

  @override
  Widget build(BuildContext context) {
    final now = watchNow(ref);
    final classes = widget.classes;
    final days = weekDays(classes);
    final today = days.contains(now.day) ? now.day : null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        SegmentedButton<_View>(
          segments: const [
            ButtonSegment(value: _View.day, label: Text('Day')),
            ButtonSegment(value: _View.week, label: Text('Week')),
          ],
          selected: {_view},
          showSelectedIcon: false,
          onSelectionChanged: (v) => setState(() => _view = v.first),
        ),
        if (_view == _View.day)
          ..._day(context, now, days, today)
        else
          _WeekList(
            classes: classes,
            days: days,
            today: today,
            now: now,
            section: widget.section,
            department: widget.department,
          ),
      ],
    );
  }

  List<Widget> _day(
    BuildContext context,
    DhakaNow now,
    List<RoutineDay> days,
    RoutineDay? today,
  ) {
    final classes = widget.classes;
    // Today while it has a class to come; once they're over (or on a day off), the
    // day of the next one.
    final upcoming = nextClass(classes, now);
    final todayLeft = classes.any(
      (c) => c.day == now.day && classState(c, now) != ClassState.over,
    );
    final opening = today != null && (todayLeft || upcoming == null)
        ? today
        : upcoming?.c.day ?? today;
    final day = _picked ?? opening ?? days.first;
    final onDay = [
      for (final c in classes)
        if (c.day == day) c,
    ];
    final scheme = Theme.of(context).colorScheme;
    // The first class after the end of a day off.
    final after = onDay.isEmpty
        ? nextClass(classes, (day: day, minutes: 24 * 60, date: now.date))
        : null;
    return [
      DayStrip(
        days: days,
        selected: day,
        today: today,
        dates: weekDates(now),
        hasClasses: (d) => classes.any((c) => c.day == d),
        onSelect: (d) => setState(() => _picked = d),
      ),
      Text(
        '${dayName(day)}${day == today ? ', today' : ''}',
        style: Theme.of(context).textTheme.titleMedium
            ?.copyWith(fontWeight: FontWeight.w700),
      ),
      if (onDay.isEmpty)
        DecoratedBox(
          decoration: BoxDecoration(
            color: scheme.surfaceContainer,
            borderRadius: BorderRadius.circular(24),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 4,
              children: [
                Text(
                  'No classes on ${dayName(day)}.',
                  style: Theme.of(context).textTheme.titleMedium
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
                Text(
                  after == null
                      ? 'Enjoy the day off.'
                      : 'Next: ${dayName(after.c.day)}, ${clockTime(after.c.start)}, ${after.c.course.title ?? after.c.course.code}',
                  style: TextStyle(color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
        )
      else
        DayClasses(
          classes: onDay,
          section: widget.section,
          department: widget.department,
          now: day == today ? now : null,
        ),
    ];
  }
}

/// The whole week: each day's classes as short rows (time, course, room,
/// teacher), a tap from the class in full.
class _WeekList extends StatelessWidget {
  const _WeekList({
    required this.classes,
    required this.days,
    required this.today,
    required this.now,
    required this.section,
    required this.department,
  });

  final List<RoutineClass> classes;
  final List<RoutineDay> days;
  final RoutineDay? today;
  final DhakaNow now;
  final String section;
  final RoutineDepartmentSlug department;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dates = weekDates(now);
    final (labColor, onLab) = examColors(context, ExamKind.lab);
    return ClipRRect(
      borderRadius: BorderRadius.circular(24),
      child: ColoredBox(
        color: scheme.surfaceContainerLow,
        child: Column(
          children: [
            for (final (i, day) in days.indexed)
              Builder(
                builder: (context) {
                  final onDay = [
                    for (final c in classes)
                      if (c.day == day) c,
                  ];
                  final isToday = day == today;
                  return Container(
                    decoration: BoxDecoration(
                      color: isToday
                          ? scheme.primaryContainer.withValues(alpha: 0.4)
                          : null,
                      border: i == 0
                          ? null
                          : Border(
                              top: BorderSide(
                                color: scheme.surfaceContainerHighest,
                              ),
                            ),
                    ),
                    padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 8,
                      children: [
                        SizedBox(
                          width: MediaQuery.textScalerOf(context).scale(40),
                          child: Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (isToday)
                                  Text(
                                    'TODAY',
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w700,
                                      color: scheme.primary,
                                      letterSpacing: 0.4,
                                    ),
                                  ),
                                Text(
                                  shortDayName(day),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                Text(
                                  '${dates[day]?.day ?? ''}',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: scheme.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        Expanded(
                          child: onDay.isEmpty
                              ? Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 8,
                                  ),
                                  child: Text(
                                    'No classes',
                                    style: TextStyle(
                                      color: scheme.onSurfaceVariant,
                                    ),
                                  ),
                                )
                              : Column(
                                  spacing: 4,
                                  children: [
                                    for (final c in onDay)
                                      _WeekRow(
                                        c: c,
                                        on:
                                            classState(c, now) ==
                                            ClassState.now,
                                        color: isLab(c)
                                            ? labColor
                                            : scheme.surfaceContainerHighest,
                                        foreground: isLab(c)
                                            ? onLab
                                            : scheme.onSurface,
                                        section: section,
                                        department: department,
                                      ),
                                  ],
                                ),
                        ),
                      ],
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }
}

class _WeekRow extends StatelessWidget {
  const _WeekRow({
    required this.c,
    required this.on,
    required this.color,
    required this.foreground,
    required this.section,
    required this.department,
  });

  final RoutineClass c;
  final bool on;
  final Color color;
  final Color foreground;
  final String section;
  final RoutineDepartmentSlug department;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final muted = foreground.withValues(alpha: 0.8);
    final start = clockTime(c.start);
    return Semantics(
      button: true,
      label: [
        c.course.title ?? c.course.code,
        timeRange(c.start, c.end),
        'room ${c.room}',
        if (on) 'now',
      ].join(', '),
      excludeSemantics: true,
      child: Material(
        color: color,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: on
              ? BorderSide(color: scheme.primary, width: 2)
              : BorderSide.none,
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => showClassSheet(
            context,
            c: c,
            section: section,
            department: department,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Row(
              spacing: 8,
              children: [
                SizedBox(
                  width: MediaQuery.textScalerOf(context).scale(44),
                  child: Text(
                    start.substring(0, start.length - 3),
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: muted,
                      fontSize: 13,
                    ),
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        [c.course.code, ?c.labGroup].join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: foreground,
                          fontSize: 13,
                        ),
                      ),
                      Text(
                        [
                          if (c case AttendedClass(:final sections))
                            attendingLabel(sections),
                          c.room,
                        ].join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: muted, fontSize: 12),
                      ),
                    ],
                  ),
                ),
                if (c.teacher case final t?)
                  Text(
                    t.initials,
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: muted,
                      fontSize: 12,
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A section's teachers as chips: each opens who they are, what they teach the
/// section, how to reach them and the way to their week.
class TeacherChips extends StatelessWidget {
  const TeacherChips({
    super.key,
    required this.classes,
    required this.section,
    required this.department,
  });

  final List<RoutineClass> classes;
  final String section;
  final RoutineDepartmentSlug department;

  /// What [t] teaches the section, with the lab group when they have only one
  /// group's labs: "Computer Networks Lab · 67_B1 lab".
  List<String> _courses(RoutineTeacher t) {
    final of = [
      for (final c in classes)
        if (c.teacher?.initials == t.initials) c,
    ];
    return [
      for (final code in {for (final c in of) c.course.code})
        switch ({
          for (final c in of)
            if (c.course.code == code) c.labGroup,
        }) {
          final groups when groups.length == 1 && groups.first != null =>
            '${of.firstWhere((c) => c.course.code == code).course.title ?? code} · ${groupLabel(section, groups.first!)} lab',
          _ => of.firstWhere((c) => c.course.code == code).course.title ?? code,
        },
    ];
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final teachers = {
      for (final t in classes.map((c) => c.teacher).nonNulls) t.initials: t,
    }.values.toList();
    if (teachers.isEmpty) return const SizedBox.shrink();
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      clipBehavior: Clip.none,
      child: Row(
        spacing: 8,
        children: [
          for (final t in teachers)
            Material(
              shape: StadiumBorder(
                side: BorderSide(color: scheme.outlineVariant),
              ),
              clipBehavior: Clip.antiAlias,
              color: Colors.transparent,
              child: InkWell(
                onTap: () => showTeacherSheet(
                  context,
                  teacher: t,
                  courses: _courses(t),
                  department: department,
                ),
                child: Padding(
                  padding: EdgeInsets.fromLTRB(
                    t.name == null ? 16 : 4,
                    4,
                    16,
                    4,
                  ),
                  child: Row(
                    spacing: 10,
                    children: [
                      // Initials beside a name; alone, they're the name.
                      if (t.name != null)
                        CircleAvatar(
                          radius: 18,
                          backgroundColor: scheme.primary,
                          child: Text(
                            t.initials.length > 5
                                ? t.initials.substring(0, 5)
                                : t.initials,
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              color: scheme.onPrimary,
                            ),
                          ),
                        ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            teacherName(t.initials, t.name),
                            style: const TextStyle(
                              fontWeight: FontWeight.w600,
                              fontSize: 14,
                            ),
                          ),
                          Text(
                            {
                              for (final c in classes)
                                if (c.teacher?.initials == t.initials)
                                  c.course.code,
                            }.join(', '),
                            style: TextStyle(
                              fontSize: 12,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The lab groups as filter chips: the whole section, or one group.
class GroupChips extends StatelessWidget {
  const GroupChips({
    super.key,
    required this.routine,
    required this.group,
    required this.onChanged,
  });

  final RoutineSection routine;
  final String? group;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    child: Row(
      spacing: 8,
      children: [
        for (final g in [null, ...routine.labGroups])
          ChoiceChip(
            label: Text(
              g == null ? 'Both groups' : groupLabel(routine.section, g),
            ),
            selected: g == group,
            showCheckmark: false,
            onSelected: (_) => onChanged(g),
          ),
      ],
    ),
  );
}

/// The PDF of a section's week: pick the lab group, then share or save it (the
/// share sheet has "Save to Files" and Drive).
Future<void> showRoutinePdfSheet(
  BuildContext context,
  WidgetRef ref, {
  required RoutineSection routine,
  required String? group,
}) => showModalBottomSheet<void>(
  context: context,
  useRootNavigator: true,
  showDragHandle: true,
  builder: (sheet) => Theme(
    data: Theme.of(context),
    child: _PdfSheet(routine: routine, group: group),
  ),
);

class _PdfSheet extends ConsumerStatefulWidget {
  const _PdfSheet({required this.routine, required this.group});

  final RoutineSection routine;
  final String? group;

  @override
  ConsumerState<_PdfSheet> createState() => _PdfSheetState();
}

class _PdfSheetState extends ConsumerState<_PdfSheet> {
  late String? _group = widget.group;
  var _busy = false;

  RoutinePick get _pick => (
    department: departmentOf(widget.routine.version),
    section: widget.routine.section,
    group: _group,
  );

  String get _label => pickLabel(_pick.section, _pick.group);

  String get _fileName =>
      '${_label.replaceAll(RegExp(r'[^A-Za-z0-9_.-]+'), '_')}_routine_v${widget.routine.version.version}.pdf';

  Future<void> _share(BuildContext button) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await sharePaper(
        button,
        dio: ref.read(dioProvider),
        url: routinePdfUrl(_pick),
        fileName: _fileName,
      );
      if (mounted) Navigator.of(context).pop();
    } on Object catch (error) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            isOffline(error)
                ? "You're offline. Connect to download the PDF."
                : "Couldn't make the PDF. Try again.",
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final routine = widget.routine;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            Text(
              'Routine PDF',
              style: expressive(26, color: theme.colorScheme.onSurface),
            ),
            Text(
              'One A4 page of $_label’s week, with the routine’s version (v${routine.version.version}) and a code that opens the latest one.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            if (routine.labGroups.isNotEmpty)
              RadioGroup<String?>(
                groupValue: _group,
                onChanged: (g) => setState(() => _group = g),
                child: Column(
                  children: [
                    for (final g in [...routine.labGroups, null])
                      RadioListTile<String?>(
                        value: g,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          g == null
                              ? 'Whole section (${routine.section})'
                              : groupLabel(routine.section, g),
                        ),
                        subtitle: Text(
                          g == null
                              ? 'Both lab groups’ labs'
                              : 'The section’s classes and lab group $g’s labs',
                        ),
                      ),
                  ],
                ),
              ),
            Builder(
              builder: (button) => FilledButton.icon(
                onPressed: _busy ? null : () => unawaited(_share(button)),
                icon: _busy
                    ? const SizedBox.square(
                        dimension: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.ios_share_rounded),
                label: Text(_busy ? 'Making the PDF…' : 'Save or share'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A teacher's week as a PDF, to save or share.
Future<void> shareTeacherPdf(
  BuildContext button,
  WidgetRef ref,
  RoutineTeacherWeek week,
) async {
  final messenger = ScaffoldMessenger.of(button);
  final pick = (
    department: departmentOf(week.version),
    initials: week.teacher.initials,
  );
  try {
    await sharePaper(
      button,
      dio: ref.read(dioProvider),
      url: teacherPdfUrl(pick),
      fileName:
          '${week.teacher.initials.replaceAll(RegExp(r'[^A-Za-z0-9_.-]+'), '_')}_routine_v${week.version.version}.pdf',
    );
  } on Object catch (error) {
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          isOffline(error)
              ? "You're offline. Connect to download the PDF."
              : "Couldn't make the PDF. Try again.",
        ),
      ),
    );
  }
}
