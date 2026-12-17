// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:json_annotation/json_annotation.dart';

import 'chat_report_reason.dart';

part 'create_chat_report_input.g.dart';

@JsonSerializable()
class CreateChatReportInput {
  const CreateChatReportInput({required this.chatId, required this.reason});

  factory CreateChatReportInput.fromJson(Map<String, Object?> json) =>
      _$CreateChatReportInputFromJson(json);

  final String chatId;
  final ChatReportReason reason;

  Map<String, Object?> toJson() => _$CreateChatReportInputToJson(this);
}
