// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'create_chat_report_input.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

CreateChatReportInput _$CreateChatReportInputFromJson(
  Map<String, dynamic> json,
) => CreateChatReportInput(
  chatId: json['chatId'] as String,
  reason: ChatReportReason.fromJson(json['reason'] as String),
);

Map<String, dynamic> _$CreateChatReportInputToJson(
  CreateChatReportInput instance,
) => <String, dynamic>{
  'chatId': instance.chatId,
  'reason': _$ChatReportReasonEnumMap[instance.reason]!,
};

const _$ChatReportReasonEnumMap = {
  ChatReportReason.harassment: 'harassment',
  ChatReportReason.sexual: 'sexual',
  ChatReportReason.spam: 'spam',
  ChatReportReason.danger: 'danger',
  ChatReportReason.other: 'other',
  ChatReportReason.$unknown: r'$unknown',
};
