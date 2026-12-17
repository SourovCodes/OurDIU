// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'chat_status.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

ChatStatus _$ChatStatusFromJson(Map<String, dynamic> json) => ChatStatus(
  enabled: json['enabled'] as bool,
  online: (json['online'] as num).toInt(),
);

Map<String, dynamic> _$ChatStatusToJson(ChatStatus instance) =>
    <String, dynamic>{'enabled': instance.enabled, 'online': instance.online};
