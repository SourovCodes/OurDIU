import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'prefs.dart';

/// System, light or dark, from Account → Appearance.
class AppearanceSetting extends Notifier<ThemeMode> {
  static const _key = 'theme_mode';

  @override
  ThemeMode build() => ThemeMode.values.firstWhere(
    (mode) => mode.name == ref.watch(prefsProvider).getString(_key),
    orElse: () => ThemeMode.system,
  );

  void set(ThemeMode mode) {
    state = mode;
    ref.read(prefsProvider).setString(_key, mode.name);
  }
}

final appearanceProvider = NotifierProvider<AppearanceSetting, ThemeMode>(
  AppearanceSetting.new,
);

/// Courses opened (from search, Browse or a link), most recent first (up to 5),
/// shown as shortcuts on Home and in search.
class RecentCourses extends Notifier<List<int>> {
  static const _key = 'recent_course_ids';

  @override
  List<int> build() => [
    for (final id in ref.watch(prefsProvider).getStringList(_key) ?? const [])
      ?int.tryParse(id),
  ];

  void add(int courseId) {
    state = [courseId, ...state.where((id) => id != courseId)].take(5).toList();
    ref.read(prefsProvider).setStringList(_key, [
      for (final id in state) '$id',
    ]);
  }
}

final recentCoursesProvider = NotifierProvider<RecentCourses, List<int>>(
  RecentCourses.new,
);

/// The department the reader last opened: Browse leads with it and Home lists
/// it first, as the website does with its `qb_department` cookie.
class MyDepartment extends Notifier<int?> {
  static const _key = 'my_department_id';

  @override
  int? build() => ref.watch(prefsProvider).getInt(_key);

  void set(int departmentId) {
    if (state == departmentId) return;
    state = departmentId;
    ref.read(prefsProvider).setInt(_key, departmentId);
  }
}

final myDepartmentProvider = NotifierProvider<MyDepartment, int?>(
  MyDepartment.new,
);

/// Whether Account → Study with AI was opened; until then its tile stands out.
class StudyWithAiSeen extends Notifier<bool> {
  static const _key = 'study_with_ai_seen';

  @override
  bool build() => ref.watch(prefsProvider).getBool(_key) ?? false;

  void see() {
    if (state) return;
    state = true;
    ref.read(prefsProvider).setBool(_key, true);
  }
}

final studyWithAiSeenProvider = NotifierProvider<StudyWithAiSeen, bool>(
  StudyWithAiSeen.new,
);
