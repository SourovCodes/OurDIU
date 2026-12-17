// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:json_annotation/json_annotation.dart';

part 'chat_status.g.dart';

@JsonSerializable()
class ChatStatus {
  const ChatStatus({required this.enabled, required this.online});

  factory ChatStatus.fromJson(Map<String, Object?> json) =>
      _$ChatStatusFromJson(json);

  final bool enabled;
  final int online;

  Map<String, Object?> toJson() => _$ChatStatusToJson(this);
}
