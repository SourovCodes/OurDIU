// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'chat_me.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

ChatMe _$ChatMeFromJson(Map<String, dynamic> json) => ChatMe(
  canChat: json['canChat'] as bool,
  department: json['department'] as String?,
  ban: json['ban'] == null
      ? null
      : ChatBan.fromJson(json['ban'] as Map<String, dynamic>),
  warned: json['warned'] as bool,
);

Map<String, dynamic> _$ChatMeToJson(ChatMe instance) => <String, dynamic>{
  'canChat': instance.canChat,
  'department': instance.department,
  'ban': instance.ban,
  'warned': instance.warned,
};
