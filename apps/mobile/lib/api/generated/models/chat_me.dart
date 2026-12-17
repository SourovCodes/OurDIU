// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:json_annotation/json_annotation.dart';

import 'chat_ban.dart';

part 'chat_me.g.dart';

@JsonSerializable()
class ChatMe {
  const ChatMe({
    required this.canChat,
    required this.department,
    required this.ban,
    required this.warned,
  });

  factory ChatMe.fromJson(Map<String, Object?> json) => _$ChatMeFromJson(json);

  final bool canChat;
  final String? department;
  final ChatBan? ban;
  final bool warned;

  Map<String, Object?> toJson() => _$ChatMeToJson(this);
}
