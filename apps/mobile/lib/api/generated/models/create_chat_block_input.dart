// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:json_annotation/json_annotation.dart';

part 'create_chat_block_input.g.dart';

@JsonSerializable()
class CreateChatBlockInput {
  const CreateChatBlockInput({required this.chatId});

  factory CreateChatBlockInput.fromJson(Map<String, Object?> json) =>
      _$CreateChatBlockInputFromJson(json);

  final String chatId;

  Map<String, Object?> toJson() => _$CreateChatBlockInputToJson(this);
}
