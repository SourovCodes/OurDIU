// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:json_annotation/json_annotation.dart';

part 'created_chat_report.g.dart';

@JsonSerializable()
class CreatedChatReport {
  const CreatedChatReport({required this.id});

  factory CreatedChatReport.fromJson(Map<String, Object?> json) =>
      _$CreatedChatReportFromJson(json);

  final int id;

  Map<String, Object?> toJson() => _$CreatedChatReportToJson(this);
}
