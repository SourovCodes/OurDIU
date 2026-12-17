// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'chat_ban.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

ChatBan _$ChatBanFromJson(Map<String, dynamic> json) => ChatBan(
  until: json['until'] == null ? null : DateTime.parse(json['until'] as String),
);

Map<String, dynamic> _$ChatBanToJson(ChatBan instance) => <String, dynamic>{
  'until': instance.until?.toIso8601String(),
};
