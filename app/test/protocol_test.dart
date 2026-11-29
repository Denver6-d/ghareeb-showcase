import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/network/server_config.dart';
import 'package:ghareeb/state/session.dart';

import 'support/fakes.dart';

// The JSON below is copied from the examples in docs/protocol.md.

void main() {
  group('server -> client parsing', () {
    test('auth_ok', () {
      final authOk = parseServerMessage('{ "type": "auth_ok" }') as AuthOk;
      expect(authOk.suspended, isFalse);
    });

    test('auth_ok for a suspended account', () {
      final authOk = parseServerMessage('{ "type": "auth_ok", "suspended": true }') as AuthOk;
      expect(authOk.suspended, isTrue);
    });

    test('help_suggested', () {
      final help =
          parseServerMessage(
                '{ "type": "help_suggested", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }',
              )
              as HelpSuggested;
      expect(help.chatId, '342f4e72-8401-41b7-b4ac-99a0e71848e5');
      expect(help.level, HelpLevel.concern, reason: 'a server without levels counts as concern');
    });

    test('help_suggested with a level', () {
      HelpLevel levelOf(String json) => (parseServerMessage(json) as HelpSuggested).level;
      expect(levelOf('{ "type": "help_suggested", "chatId": "c1", "level": "concern" }'), HelpLevel.concern);
      expect(levelOf('{ "type": "help_suggested", "chatId": "c1", "level": "intent" }'), HelpLevel.intent);
      expect(levelOf('{ "type": "help_suggested", "chatId": "c1", "level": "unknown" }'), HelpLevel.concern);
    });

    test('report_received', () {
      final received =
          parseServerMessage('{ "type": "report_received", "chatId": "c1" }') as ReportReceived;
      expect(received.chatId, 'c1');
    });

    test('blocked', () {
      final blocked = parseServerMessage('{ "type": "blocked", "chatId": "c1" }') as Blocked;
      expect(blocked.chatId, 'c1');
    });

    test('presence with a number', () {
      final presence = parseServerMessage('{ "type": "presence", "online": 128 }') as Presence;
      expect(presence.online, 128);
    });

    test('presence with null, when the server hides the number', () {
      final presence = parseServerMessage('{ "type": "presence", "online": null }') as Presence;
      expect(presence.online, isNull);
    });

    test('queued', () {
      expect(parseServerMessage('{ "type": "queued" }'), isA<Queued>());
    });

    test('queue_left', () {
      expect(parseServerMessage('{ "type": "queue_left" }'), isA<QueueLeft>());
    });

    test('matched with a role', () {
      final message = parseServerMessage(
        '{ "type": "matched", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "kind": "venting", '
        '"yourRole": "listener", "partner": { "gender": "female" } }',
      );
      expect(message, isA<Matched>());
      final matched = message as Matched;
      expect(matched.chatId, '342f4e72-8401-41b7-b4ac-99a0e71848e5');
      expect(matched.kind, ChatKind.venting);
      expect(matched.yourRole, ChatRole.listener);
      expect(matched.partnerGender, Gender.female);
      expect(matched.partnerThanks, 0, reason: 'a server without the thanks feature sends no count');
    });

    test('matched with the partner thanks count', () {
      final matched =
          parseServerMessage(
                '{ "type": "matched", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", '
                '"kind": "venting", "yourRole": "venter", "partner": { "gender": "female", "thanks": 40 } }',
              )
              as Matched;
      expect(matched.yourRole, ChatRole.venter);
      expect(matched.partnerGender, Gender.female);
      expect(matched.partnerThanks, 40);
    });

    test('chat_resumed has the same fields as matched', () {
      final resumed =
          parseServerMessage(
                '{ "type": "chat_resumed", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", '
                '"kind": "venting", "yourRole": "venter", "partner": { "gender": "female", "thanks": 41 } }',
              )
              as ChatResumed;
      expect(resumed.chatId, '342f4e72-8401-41b7-b4ac-99a0e71848e5');
      expect(resumed.kind, ChatKind.venting);
      expect(resumed.yourRole, ChatRole.venter);
      expect(resumed.partnerGender, Gender.female);
      expect(resumed.partnerThanks, 41);

      final boredom =
          parseServerMessage(
                '{"type":"chat_resumed","chatId":"c1","kind":"boredom","yourRole":null,'
                '"partner":{"gender":"unspecified","thanks":0}}',
              )
              as ChatResumed;
      expect(boredom.yourRole, isNull);
      expect(boredom.partnerThanks, 0);
    });

    test('partner_typing', () {
      final typing =
          parseServerMessage(
                '{ "type": "partner_typing", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }',
              )
              as PartnerTyping;
      expect(typing.chatId, '342f4e72-8401-41b7-b4ac-99a0e71848e5');
    });

    test('partner_away', () {
      final away =
          parseServerMessage(
                '{ "type": "partner_away", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", '
                '"graceSeconds": 30 }',
              )
              as PartnerAway;
      expect(away.chatId, '342f4e72-8401-41b7-b4ac-99a0e71848e5');
      expect(away.graceSeconds, 30);
    });

    test('partner_back', () {
      final back = parseServerMessage('{ "type": "partner_back", "chatId": "c1" }') as PartnerBack;
      expect(back.chatId, 'c1');
    });

    test('thanks_sent', () {
      final sent = parseServerMessage('{ "type": "thanks_sent", "chatId": "c1" }') as ThanksSent;
      expect(sent.chatId, 'c1');
    });

    test('you_were_thanked', () {
      final thanked =
          parseServerMessage('{ "type": "you_were_thanked", "chatId": "c1" }') as YouWereThanked;
      expect(thanked.chatId, 'c1');
    });

    test('matched for boredom has a null role', () {
      final matched =
          parseServerMessage(
                '{"type":"matched","chatId":"c1","kind":"boredom","yourRole":null,'
                '"partner":{"gender":"unspecified"}}',
              )
              as Matched;
      expect(matched.kind, ChatKind.boredom);
      expect(matched.yourRole, isNull);
      expect(matched.partnerGender, Gender.unspecified);
    });

    test('matched for every kind, role and gender', () {
      for (final kind in ChatKind.values) {
        for (final role in <ChatRole?>[null, ...ChatRole.values]) {
          for (final gender in Gender.values) {
            final matched =
                parseServerMessage(
                      jsonEncode({
                        'type': 'matched',
                        'chatId': 'c1',
                        'kind': kind.wire,
                        'yourRole': role?.wire,
                        'partner': {'gender': gender.wire},
                      }),
                    )
                    as Matched;
            expect(matched.kind, kind);
            expect(matched.yourRole, role);
            expect(matched.partnerGender, gender);
          }
        }
      }
    });

    test('message', () {
      final message =
          parseServerMessage(
                '{ "type": "message", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", '
                '"messageId": "a99d0776-21e1-45fd-b5c8-fad0065ecc4f", "text": "مرحبا", '
                '"sentAt": 1795813638581 }',
              )
              as IncomingMessage;
      expect(message.chatId, '342f4e72-8401-41b7-b4ac-99a0e71848e5');
      expect(message.messageId, 'a99d0776-21e1-45fd-b5c8-fad0065ecc4f');
      expect(message.text, 'مرحبا');
      expect(message.sentAt, DateTime.fromMillisecondsSinceEpoch(1795813638581, isUtc: true));
    });

    test('message_ack', () {
      final ack =
          parseServerMessage(
                '{ "type": "message_ack", "clientMessageId": "c-17", '
                '"messageId": "a99d0776-21e1-45fd-b5c8-fad0065ecc4f", "sentAt": 1795813638581 }',
              )
              as MessageAck;
      expect(ack.clientMessageId, 'c-17');
      expect(ack.messageId, 'a99d0776-21e1-45fd-b5c8-fad0065ecc4f');
      expect(ack.sentAt.millisecondsSinceEpoch, 1795813638581);
    });

    test('chat_ended with every reason', () {
      const expected = {
        'you_ended': ChatEndReason.youEnded,
        'partner_ended': ChatEndReason.partnerEnded,
        'partner_disconnected': ChatEndReason.partnerDisconnected,
        'reconnect_timeout': ChatEndReason.reconnectTimeout,
        'account_suspended': ChatEndReason.accountSuspended,
      };
      for (final MapEntry(key: wire, value: reason) in expected.entries) {
        final ended =
            parseServerMessage('{"type":"chat_ended","chatId":"c1","reason":"$wire"}') as ChatEnded;
        expect(ended.chatId, 'c1');
        expect(ended.reason, reason);
      }
    });

    test('error with a clientMessageId', () {
      final error =
          parseServerMessage(
                '{ "type": "error", "code": "links_not_allowed", "clientMessageId": "c-17" }',
              )
              as ServerError;
      expect(error.code, ErrorCodes.linksNotAllowed);
      expect(error.clientMessageId, 'c-17');
    });

    test('error with every code in the protocol', () {
      // The 26 codes of the table in docs/protocol.md, section 4.
      const documented = [
        'not_authenticated',
        'auth_failed',
        'auth_timeout',
        'replaced',
        'already_authenticated',
        'invalid_json',
        'invalid_message',
        'invalid_role',
        'gender_required',
        'already_in_queue',
        'already_in_chat',
        'not_in_chat',
        'partner_away',
        'text_empty',
        'text_too_long',
        'links_not_allowed',
        'rate_limited',
        'message_blocked',
        'personal_info_not_allowed',
        'thanks_not_allowed',
        'already_thanked',
        'thanks_expired',
        'already_reported',
        'report_expired',
        'block_expired',
        'account_suspended',
      ];
      expect(documented, hasLength(26));
      expect(ErrorCodes.all, unorderedEquals(documented));
      for (final code in documented) {
        final error = parseServerMessage('{"type":"error","code":"$code"}') as ServerError;
        expect(error.code, code);
        expect(error.clientMessageId, isNull);
      }
    });

    test('an unknown error code still parses, so a newer server does not break the app', () {
      final error = parseServerMessage('{"type":"error","code":"brand_new"}') as ServerError;
      expect(error.code, 'brand_new');
    });

    test('malformed or unknown frames are ignored', () {
      const frames = [
        'not json',
        '[]',
        '"text"',
        '{}',
        '{"type":"no_such_type"}',
        '{"type":"matched","chatId":"c1","kind":"gossip","yourRole":null,"partner":{"gender":"male"}}',
        '{"type":"matched","chatId":"c1","kind":"venting","yourRole":"boss","partner":{"gender":"male"}}',
        '{"type":"matched","chatId":"c1","kind":"venting","yourRole":"listener"}',
        '{"type":"matched","chatId":"c1","kind":"venting","yourRole":"listener","partner":{"gender":"robot"}}',
        '{"type":"message","chatId":"c1","messageId":"m1","text":5,"sentAt":1}',
        '{"type":"message","chatId":"c1","messageId":"m1","text":"x"}',
        '{"type":"message_ack","clientMessageId":"c-1","messageId":"m1","sentAt":"now"}',
        '{"type":"chat_ended","chatId":"c1","reason":"exploded"}',
        '{"type":"error"}',
        '{"type":"presence"}',
        '{"type":"presence","online":"many"}',
        '{"type":"presence","online":-1}',
        '{"type":"partner_typing"}',
        '{"type":"partner_away","chatId":"c1"}',
        '{"type":"partner_away","chatId":"c1","graceSeconds":"30"}',
        '{"type":"partner_back","chatId":5}',
        '{"type":"thanks_sent"}',
        '{"type":"you_were_thanked"}',
        '{"type":"help_suggested"}',
        '{"type":"report_received","chatId":7}',
        '{"type":"blocked"}',
        '{"type":"chat_resumed","chatId":"c1","kind":"venting","yourRole":"listener"}',
      ];
      for (final frame in frames) {
        expect(parseServerMessage(frame), isNull, reason: frame);
      }
    });
  });

  group('client -> server encoding', () {
    Map<String, dynamic> encoded(ClientMessage message) =>
        jsonDecode(message.encode()) as Map<String, dynamic>;

    test('auth', () {
      expect(encoded(const AuthRequest('secret')), {'type': 'auth', 'token': 'secret'});
    });

    test('join_queue with a role', () {
      expect(
        encoded(
          const JoinQueueRequest(
            kind: ChatKind.venting,
            role: ChatRole.listener,
            gender: Gender.female,
            sameGenderOnly: true,
          ),
        ),
        {
          'type': 'join_queue',
          'kind': 'venting',
          'role': 'listener',
          'gender': 'female',
          'sameGenderOnly': true,
        },
      );
    });

    test('join_queue for boredom omits the role', () {
      expect(
        encoded(
          const JoinQueueRequest(
            kind: ChatKind.boredom,
            role: null,
            gender: Gender.unspecified,
            sameGenderOnly: false,
          ),
        ),
        {'type': 'join_queue', 'kind': 'boredom', 'gender': 'unspecified', 'sameGenderOnly': false},
      );
    });

    test('leave_queue, send_message and end_chat', () {
      expect(encoded(const LeaveQueueRequest()), {'type': 'leave_queue'});
      expect(
        encoded(const SendMessageRequest(chatId: 'c1', clientMessageId: 'c-17', text: 'مرحبا')),
        {'type': 'send_message', 'chatId': 'c1', 'clientMessageId': 'c-17', 'text': 'مرحبا'},
      );
      expect(encoded(const EndChatRequest('c1')), {'type': 'end_chat', 'chatId': 'c1'});
    });

    test('typing carries only the chat id, never any text', () {
      expect(encoded(const TypingRequest('c1')), {'type': 'typing', 'chatId': 'c1'});
    });

    test('thank_partner', () {
      expect(encoded(const ThankPartnerRequest('c1')), {'type': 'thank_partner', 'chatId': 'c1'});
    });

    test('report carries the reason and each message as { messageId, text }', () {
      expect(
        encoded(
          const ReportRequest(
            chatId: '342f4e72-8401-41b7-b4ac-99a0e71848e5',
            reason: ReportReason.harassment,
            messages: [ReportedMessage(messageId: 'a99d0776-21e1-45fd-b5c8-fad0065ecc4f', text: 'مرحبا')],
          ),
        ),
        {
          'type': 'report',
          'chatId': '342f4e72-8401-41b7-b4ac-99a0e71848e5',
          'reason': 'harassment',
          'messages': [
            {'messageId': 'a99d0776-21e1-45fd-b5c8-fad0065ecc4f', 'text': 'مرحبا'},
          ],
        },
      );
    });

    test('report reasons use the names in the protocol', () {
      expect(
        [for (final reason in ReportReason.values) reason.wire],
        ['harassment', 'sexual', 'hate', 'spam', 'personal_info', 'minor', 'other'],
      );
    });

    test('block_partner', () {
      expect(encoded(const BlockPartnerRequest('c1')), {'type': 'block_partner', 'chatId': 'c1'});
    });

    test('roles belong to the right kinds', () {
      expect(ChatKind.venting.roles, unorderedEquals([ChatRole.listener, ChatRole.venter]));
      expect(ChatKind.opinion.roles, unorderedEquals([ChatRole.giver, ChatRole.seeker]));
      expect(ChatKind.advice.roles, unorderedEquals([ChatRole.giver, ChatRole.seeker]));
      expect(ChatKind.boredom.roles, isEmpty);
    });
  });

  group('server URL', () {
    test('the default is the emulator address of the PC', () {
      const config = ServerConfig(ServerConfig.defaultBaseUrl);
      expect(config.accountsUri.toString(), 'http://10.0.2.2:8080/v1/accounts');
      expect(config.webSocketUri.toString(), 'ws://10.0.2.2:8080/v1/ws');
    });

    test('https becomes wss, and a trailing slash or path is dropped', () {
      expect(const ServerConfig('https://chat.example.org/').webSocketUri.toString(), 'wss://chat.example.org/v1/ws');
      expect(
        const ServerConfig('https://chat.example.org/').accountsUri.toString(),
        'https://chat.example.org/v1/accounts',
      );
      expect(
        const ServerConfig('http://192.168.1.20:8080/x?y=1').webSocketUri.toString(),
        'ws://192.168.1.20:8080/v1/ws',
      );
    });
  });

  group('Arabic error messages', () {
    test('every protocol error code has its own short Arabic message', () {
      final arabic = RegExp(r'[؀-ۿ]');
      for (final code in [...ErrorCodes.all, LocalErrorCodes.offline]) {
        final text = ar.error(code);
        expect(text, isNot(ar.unknownError), reason: code);
        expect(arabic.hasMatch(text), isTrue, reason: code);
        expect(text.length, lessThan(80), reason: code);
      }
    });

    test('an unknown code falls back to a generic Arabic message', () {
      expect(ar.error('brand_new'), ar.unknownError);
    });
  });

  group('Arabic wording with numbers', () {
    test('the online count reads correctly for any number, in Western digits', () {
      expect(ar.onlineNow(1), 'المتصلون الآن: 1');
      expect(ar.onlineNow(2), 'المتصلون الآن: 2');
      expect(ar.onlineNow(11), 'المتصلون الآن: 11');
      expect(ar.onlineNow(128), 'المتصلون الآن: 128');
    });

    test('the helped badge follows the Arabic counting rules', () {
      expect(ar.helpedCount(1, Gender.male), 'ساعد شخصًا واحدًا');
      expect(ar.helpedCount(2, Gender.male), 'ساعد شخصين');
      expect(ar.helpedCount(3, Gender.male), 'ساعد 3 أشخاص');
      expect(ar.helpedCount(10, Gender.male), 'ساعد 10 أشخاص');
      expect(ar.helpedCount(11, Gender.male), 'ساعد 11 شخصًا');
      expect(ar.helpedCount(40, Gender.female), 'ساعدت 40 شخصًا');
      expect(ar.helpedCount(99, Gender.female), 'ساعدت 99 شخصًا');
      expect(ar.helpedCount(100, Gender.female), 'ساعدت 100 شخص');
      expect(ar.helpedCount(105, Gender.unspecified), 'ساعد 105 أشخاص');
      expect(ar.helpedCount(140, Gender.unspecified), 'ساعد 140 شخصًا');
    });

    test('the typing word follows the partner gender, with a neutral form', () {
      expect(ar.partnerTyping(Gender.male), 'يكتب…');
      expect(ar.partnerTyping(Gender.female), 'تكتب…');
      expect(ar.partnerTyping(Gender.unspecified), 'جارٍ الكتابة…');
    });

    test('the thanks button is worded by the partner role and gender', () {
      expect(ar.thankButton(ChatKind.venting, Gender.female), 'شكرًا للمستمعة');
      expect(ar.thankButton(ChatKind.venting, Gender.male), 'شكرًا للمستمع');
      expect(ar.thankButton(ChatKind.venting, Gender.unspecified), 'شكرًا للمستمع');
      expect(ar.thankButton(ChatKind.opinion, Gender.female), 'شكرًا لصاحبة الرأي');
      expect(ar.thankButton(ChatKind.advice, Gender.male), 'شكرًا للناصح');
    });
  });
}
