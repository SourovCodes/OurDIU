// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:json_annotation/json_annotation.dart';

part 'chat_ban.g.dart';

@JsonSerializable()
class ChatBan {
  const ChatBan({required this.until});

  factory ChatBan.fromJson(Map<String, Object?> json) =>
      _$ChatBanFromJson(json);

  final DateTime? until;

  Map<String, Object?> toJson() => _$ChatBanToJson(this);
}
