// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:dio/dio.dart';
import 'package:retrofit/retrofit.dart';

import '../models/chat_me.dart';
import '../models/chat_status.dart';
import '../models/create_chat_block_input.dart';
import '../models/create_chat_report_input.dart';
import '../models/created_chat_report.dart';

part 'chat_client.g.dart';

@RestApi()
abstract class ChatClient {
  factory ChatClient(Dio dio, {String? baseUrl}) = _ChatClient;

  /// Whether the chat is open, and how many are in it.
  ///
  /// Public. Cached for 15 seconds.
  @GET('/api/v1/chat/status')
  Future<ChatStatus> getApiV1ChatStatus();

  /// What the signed-in student can do in the chat
  @GET('/api/v1/chat/me')
  Future<ChatMe> getApiV1ChatMe();

  /// Open the chat (WebSocket).
  ///
  /// Upgrades to a WebSocket into the chat: find someone, then talk one-to-one. Messages are JSON, `ChatClientMessage` and `ChatServerMessage` in `packages/shared/src/chat.ts`; send the text "ping" to keep the connection open. For DIU email accounts (and admins). A refused WebSocket is accepted, sent an `error` and closed with a 4xxx code (`CHAT_CLOSE`); without an upgrade, refusals are JSON errors.
  @GET('/api/v1/chat/socket')
  Future<void> getApiV1ChatSocket();

  /// Report the other student in a chat.
  ///
  /// Keeps the chat's last messages for admins and blocks the other student. Works while the chat is going (it ends) and for 10 minutes after it ends.
  @POST('/api/v1/chat/reports')
  Future<CreatedChatReport> postApiV1ChatReports({
    @Body() required CreateChatReportInput body,
  });

  /// Block the other student in a chat.
  ///
  /// They're never matched with you again. Ends the chat.
  @POST('/api/v1/chat/blocks')
  Future<void> postApiV1ChatBlocks({
    @Body() required CreateChatBlockInput body,
  });
}
