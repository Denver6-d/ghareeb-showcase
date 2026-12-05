// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'history_database.dart';

// ignore_for_file: type=lint
class $ChatsTable extends Chats with TableInfo<$ChatsTable, SavedChat> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ChatsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('PRIMARY KEY AUTOINCREMENT'),
  );
  static const VerificationMeta _serverChatIdMeta = const VerificationMeta('serverChatId');
  @override
  late final GeneratedColumn<String> serverChatId = GeneratedColumn<String>(
    'server_chat_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _kindMeta = const VerificationMeta('kind');
  @override
  late final GeneratedColumn<String> kind = GeneratedColumn<String>(
    'kind',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _myRoleMeta = const VerificationMeta('myRole');
  @override
  late final GeneratedColumn<String> myRole = GeneratedColumn<String>(
    'my_role',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _partnerGenderMeta = const VerificationMeta('partnerGender');
  @override
  late final GeneratedColumn<String> partnerGender = GeneratedColumn<String>(
    'partner_gender',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _startedAtMeta = const VerificationMeta('startedAt');
  @override
  late final GeneratedColumn<int> startedAt = GeneratedColumn<int>(
    'started_at',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _endedAtMeta = const VerificationMeta('endedAt');
  @override
  late final GeneratedColumn<int> endedAt = GeneratedColumn<int>(
    'ended_at',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _endReasonMeta = const VerificationMeta('endReason');
  @override
  late final GeneratedColumn<String> endReason = GeneratedColumn<String>(
    'end_reason',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    serverChatId,
    kind,
    myRole,
    partnerGender,
    startedAt,
    endedAt,
    endReason,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'chats';
  @override
  VerificationContext validateIntegrity(Insertable<SavedChat> instance, {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('server_chat_id')) {
      context.handle(
        _serverChatIdMeta,
        serverChatId.isAcceptableOrUnknown(data['server_chat_id']!, _serverChatIdMeta),
      );
    } else if (isInserting) {
      context.missing(_serverChatIdMeta);
    }
    if (data.containsKey('kind')) {
      context.handle(_kindMeta, kind.isAcceptableOrUnknown(data['kind']!, _kindMeta));
    } else if (isInserting) {
      context.missing(_kindMeta);
    }
    if (data.containsKey('my_role')) {
      context.handle(_myRoleMeta, myRole.isAcceptableOrUnknown(data['my_role']!, _myRoleMeta));
    }
    if (data.containsKey('partner_gender')) {
      context.handle(
        _partnerGenderMeta,
        partnerGender.isAcceptableOrUnknown(data['partner_gender']!, _partnerGenderMeta),
      );
    } else if (isInserting) {
      context.missing(_partnerGenderMeta);
    }
    if (data.containsKey('started_at')) {
      context.handle(_startedAtMeta, startedAt.isAcceptableOrUnknown(data['started_at']!, _startedAtMeta));
    } else if (isInserting) {
      context.missing(_startedAtMeta);
    }
    if (data.containsKey('ended_at')) {
      context.handle(_endedAtMeta, endedAt.isAcceptableOrUnknown(data['ended_at']!, _endedAtMeta));
    }
    if (data.containsKey('end_reason')) {
      context.handle(_endReasonMeta, endReason.isAcceptableOrUnknown(data['end_reason']!, _endReasonMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  SavedChat map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return SavedChat(
      id: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}id'])!,
      serverChatId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}server_chat_id'],
      )!,
      kind: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}kind'])!,
      myRole: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}my_role']),
      partnerGender: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}partner_gender'],
      )!,
      startedAt: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}started_at'])!,
      endedAt: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}ended_at']),
      endReason: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}end_reason']),
    );
  }

  @override
  $ChatsTable createAlias(String alias) {
    return $ChatsTable(attachedDatabase, alias);
  }
}

class SavedChat extends DataClass implements Insertable<SavedChat> {
  final int id;

  /// The server's chat id. Used only to attach messages to the right chat while it is open.
  final String serverChatId;
  final String kind;

  /// null for boredom.
  final String? myRole;
  final String partnerGender;

  /// Milliseconds since the Unix epoch.
  final int startedAt;
  final int? endedAt;

  /// Why the chat ended (see HistoryEndReason), or null if the app stopped before it ended.
  final String? endReason;
  const SavedChat({
    required this.id,
    required this.serverChatId,
    required this.kind,
    this.myRole,
    required this.partnerGender,
    required this.startedAt,
    this.endedAt,
    this.endReason,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['server_chat_id'] = Variable<String>(serverChatId);
    map['kind'] = Variable<String>(kind);
    if (!nullToAbsent || myRole != null) {
      map['my_role'] = Variable<String>(myRole);
    }
    map['partner_gender'] = Variable<String>(partnerGender);
    map['started_at'] = Variable<int>(startedAt);
    if (!nullToAbsent || endedAt != null) {
      map['ended_at'] = Variable<int>(endedAt);
    }
    if (!nullToAbsent || endReason != null) {
      map['end_reason'] = Variable<String>(endReason);
    }
    return map;
  }

  ChatsCompanion toCompanion(bool nullToAbsent) {
    return ChatsCompanion(
      id: Value(id),
      serverChatId: Value(serverChatId),
      kind: Value(kind),
      myRole: myRole == null && nullToAbsent ? const Value.absent() : Value(myRole),
      partnerGender: Value(partnerGender),
      startedAt: Value(startedAt),
      endedAt: endedAt == null && nullToAbsent ? const Value.absent() : Value(endedAt),
      endReason: endReason == null && nullToAbsent ? const Value.absent() : Value(endReason),
    );
  }

  factory SavedChat.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return SavedChat(
      id: serializer.fromJson<int>(json['id']),
      serverChatId: serializer.fromJson<String>(json['serverChatId']),
      kind: serializer.fromJson<String>(json['kind']),
      myRole: serializer.fromJson<String?>(json['myRole']),
      partnerGender: serializer.fromJson<String>(json['partnerGender']),
      startedAt: serializer.fromJson<int>(json['startedAt']),
      endedAt: serializer.fromJson<int?>(json['endedAt']),
      endReason: serializer.fromJson<String?>(json['endReason']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'serverChatId': serializer.toJson<String>(serverChatId),
      'kind': serializer.toJson<String>(kind),
      'myRole': serializer.toJson<String?>(myRole),
      'partnerGender': serializer.toJson<String>(partnerGender),
      'startedAt': serializer.toJson<int>(startedAt),
      'endedAt': serializer.toJson<int?>(endedAt),
      'endReason': serializer.toJson<String?>(endReason),
    };
  }

  SavedChat copyWith({
    int? id,
    String? serverChatId,
    String? kind,
    Value<String?> myRole = const Value.absent(),
    String? partnerGender,
    int? startedAt,
    Value<int?> endedAt = const Value.absent(),
    Value<String?> endReason = const Value.absent(),
  }) => SavedChat(
    id: id ?? this.id,
    serverChatId: serverChatId ?? this.serverChatId,
    kind: kind ?? this.kind,
    myRole: myRole.present ? myRole.value : this.myRole,
    partnerGender: partnerGender ?? this.partnerGender,
    startedAt: startedAt ?? this.startedAt,
    endedAt: endedAt.present ? endedAt.value : this.endedAt,
    endReason: endReason.present ? endReason.value : this.endReason,
  );
  SavedChat copyWithCompanion(ChatsCompanion data) {
    return SavedChat(
      id: data.id.present ? data.id.value : this.id,
      serverChatId: data.serverChatId.present ? data.serverChatId.value : this.serverChatId,
      kind: data.kind.present ? data.kind.value : this.kind,
      myRole: data.myRole.present ? data.myRole.value : this.myRole,
      partnerGender: data.partnerGender.present ? data.partnerGender.value : this.partnerGender,
      startedAt: data.startedAt.present ? data.startedAt.value : this.startedAt,
      endedAt: data.endedAt.present ? data.endedAt.value : this.endedAt,
      endReason: data.endReason.present ? data.endReason.value : this.endReason,
    );
  }

  @override
  String toString() {
    return (StringBuffer('SavedChat(')
          ..write('id: $id, ')
          ..write('serverChatId: $serverChatId, ')
          ..write('kind: $kind, ')
          ..write('myRole: $myRole, ')
          ..write('partnerGender: $partnerGender, ')
          ..write('startedAt: $startedAt, ')
          ..write('endedAt: $endedAt, ')
          ..write('endReason: $endReason')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode =>
      Object.hash(id, serverChatId, kind, myRole, partnerGender, startedAt, endedAt, endReason);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is SavedChat &&
          other.id == this.id &&
          other.serverChatId == this.serverChatId &&
          other.kind == this.kind &&
          other.myRole == this.myRole &&
          other.partnerGender == this.partnerGender &&
          other.startedAt == this.startedAt &&
          other.endedAt == this.endedAt &&
          other.endReason == this.endReason);
}

class ChatsCompanion extends UpdateCompanion<SavedChat> {
  final Value<int> id;
  final Value<String> serverChatId;
  final Value<String> kind;
  final Value<String?> myRole;
  final Value<String> partnerGender;
  final Value<int> startedAt;
  final Value<int?> endedAt;
  final Value<String?> endReason;
  const ChatsCompanion({
    this.id = const Value.absent(),
    this.serverChatId = const Value.absent(),
    this.kind = const Value.absent(),
    this.myRole = const Value.absent(),
    this.partnerGender = const Value.absent(),
    this.startedAt = const Value.absent(),
    this.endedAt = const Value.absent(),
    this.endReason = const Value.absent(),
  });
  ChatsCompanion.insert({
    this.id = const Value.absent(),
    required String serverChatId,
    required String kind,
    this.myRole = const Value.absent(),
    required String partnerGender,
    required int startedAt,
    this.endedAt = const Value.absent(),
    this.endReason = const Value.absent(),
  }) : serverChatId = Value(serverChatId),
       kind = Value(kind),
       partnerGender = Value(partnerGender),
       startedAt = Value(startedAt);
  static Insertable<SavedChat> custom({
    Expression<int>? id,
    Expression<String>? serverChatId,
    Expression<String>? kind,
    Expression<String>? myRole,
    Expression<String>? partnerGender,
    Expression<int>? startedAt,
    Expression<int>? endedAt,
    Expression<String>? endReason,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (serverChatId != null) 'server_chat_id': serverChatId,
      if (kind != null) 'kind': kind,
      if (myRole != null) 'my_role': myRole,
      if (partnerGender != null) 'partner_gender': partnerGender,
      if (startedAt != null) 'started_at': startedAt,
      if (endedAt != null) 'ended_at': endedAt,
      if (endReason != null) 'end_reason': endReason,
    });
  }

  ChatsCompanion copyWith({
    Value<int>? id,
    Value<String>? serverChatId,
    Value<String>? kind,
    Value<String?>? myRole,
    Value<String>? partnerGender,
    Value<int>? startedAt,
    Value<int?>? endedAt,
    Value<String?>? endReason,
  }) {
    return ChatsCompanion(
      id: id ?? this.id,
      serverChatId: serverChatId ?? this.serverChatId,
      kind: kind ?? this.kind,
      myRole: myRole ?? this.myRole,
      partnerGender: partnerGender ?? this.partnerGender,
      startedAt: startedAt ?? this.startedAt,
      endedAt: endedAt ?? this.endedAt,
      endReason: endReason ?? this.endReason,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (serverChatId.present) {
      map['server_chat_id'] = Variable<String>(serverChatId.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>(kind.value);
    }
    if (myRole.present) {
      map['my_role'] = Variable<String>(myRole.value);
    }
    if (partnerGender.present) {
      map['partner_gender'] = Variable<String>(partnerGender.value);
    }
    if (startedAt.present) {
      map['started_at'] = Variable<int>(startedAt.value);
    }
    if (endedAt.present) {
      map['ended_at'] = Variable<int>(endedAt.value);
    }
    if (endReason.present) {
      map['end_reason'] = Variable<String>(endReason.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ChatsCompanion(')
          ..write('id: $id, ')
          ..write('serverChatId: $serverChatId, ')
          ..write('kind: $kind, ')
          ..write('myRole: $myRole, ')
          ..write('partnerGender: $partnerGender, ')
          ..write('startedAt: $startedAt, ')
          ..write('endedAt: $endedAt, ')
          ..write('endReason: $endReason')
          ..write(')'))
        .toString();
  }
}

class $MessagesTable extends Messages with TableInfo<$MessagesTable, SavedMessage> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $MessagesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('PRIMARY KEY AUTOINCREMENT'),
  );
  static const VerificationMeta _chatIdMeta = const VerificationMeta('chatId');
  @override
  late final GeneratedColumn<int> chatId = GeneratedColumn<int>(
    'chat_id',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('REFERENCES chats (id) ON DELETE CASCADE'),
  );
  static const VerificationMeta _messageIdMeta = const VerificationMeta('messageId');
  @override
  late final GeneratedColumn<String> messageId = GeneratedColumn<String>(
    'message_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _mineMeta = const VerificationMeta('mine');
  @override
  late final GeneratedColumn<bool> mine = GeneratedColumn<bool>(
    'mine',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('CHECK ("mine" IN (0, 1))'),
  );
  static const VerificationMeta _bodyMeta = const VerificationMeta('body');
  @override
  late final GeneratedColumn<String> body = GeneratedColumn<String>(
    'body',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _sentAtMeta = const VerificationMeta('sentAt');
  @override
  late final GeneratedColumn<int> sentAt = GeneratedColumn<int>(
    'sent_at',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [id, chatId, messageId, mine, body, sentAt];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'messages';
  @override
  VerificationContext validateIntegrity(Insertable<SavedMessage> instance, {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('chat_id')) {
      context.handle(_chatIdMeta, chatId.isAcceptableOrUnknown(data['chat_id']!, _chatIdMeta));
    } else if (isInserting) {
      context.missing(_chatIdMeta);
    }
    if (data.containsKey('message_id')) {
      context.handle(_messageIdMeta, messageId.isAcceptableOrUnknown(data['message_id']!, _messageIdMeta));
    } else if (isInserting) {
      context.missing(_messageIdMeta);
    }
    if (data.containsKey('mine')) {
      context.handle(_mineMeta, mine.isAcceptableOrUnknown(data['mine']!, _mineMeta));
    } else if (isInserting) {
      context.missing(_mineMeta);
    }
    if (data.containsKey('body')) {
      context.handle(_bodyMeta, body.isAcceptableOrUnknown(data['body']!, _bodyMeta));
    } else if (isInserting) {
      context.missing(_bodyMeta);
    }
    if (data.containsKey('sent_at')) {
      context.handle(_sentAtMeta, sentAt.isAcceptableOrUnknown(data['sent_at']!, _sentAtMeta));
    } else if (isInserting) {
      context.missing(_sentAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  List<Set<GeneratedColumn>> get uniqueKeys => [
    {chatId, messageId},
  ];
  @override
  SavedMessage map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return SavedMessage(
      id: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}id'])!,
      chatId: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}chat_id'])!,
      messageId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}message_id'],
      )!,
      mine: attachedDatabase.typeMapping.read(DriftSqlType.bool, data['${effectivePrefix}mine'])!,
      body: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}body'])!,
      sentAt: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}sent_at'])!,
    );
  }

  @override
  $MessagesTable createAlias(String alias) {
    return $MessagesTable(attachedDatabase, alias);
  }
}

class SavedMessage extends DataClass implements Insertable<SavedMessage> {
  final int id;
  final int chatId;

  /// The server's message id, so the same message is never saved twice.
  final String messageId;
  final bool mine;
  final String body;

  /// The server time of the message, in milliseconds since the Unix epoch.
  final int sentAt;
  const SavedMessage({
    required this.id,
    required this.chatId,
    required this.messageId,
    required this.mine,
    required this.body,
    required this.sentAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['chat_id'] = Variable<int>(chatId);
    map['message_id'] = Variable<String>(messageId);
    map['mine'] = Variable<bool>(mine);
    map['body'] = Variable<String>(body);
    map['sent_at'] = Variable<int>(sentAt);
    return map;
  }

  MessagesCompanion toCompanion(bool nullToAbsent) {
    return MessagesCompanion(
      id: Value(id),
      chatId: Value(chatId),
      messageId: Value(messageId),
      mine: Value(mine),
      body: Value(body),
      sentAt: Value(sentAt),
    );
  }

  factory SavedMessage.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return SavedMessage(
      id: serializer.fromJson<int>(json['id']),
      chatId: serializer.fromJson<int>(json['chatId']),
      messageId: serializer.fromJson<String>(json['messageId']),
      mine: serializer.fromJson<bool>(json['mine']),
      body: serializer.fromJson<String>(json['body']),
      sentAt: serializer.fromJson<int>(json['sentAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'chatId': serializer.toJson<int>(chatId),
      'messageId': serializer.toJson<String>(messageId),
      'mine': serializer.toJson<bool>(mine),
      'body': serializer.toJson<String>(body),
      'sentAt': serializer.toJson<int>(sentAt),
    };
  }

  SavedMessage copyWith({int? id, int? chatId, String? messageId, bool? mine, String? body, int? sentAt}) =>
      SavedMessage(
        id: id ?? this.id,
        chatId: chatId ?? this.chatId,
        messageId: messageId ?? this.messageId,
        mine: mine ?? this.mine,
        body: body ?? this.body,
        sentAt: sentAt ?? this.sentAt,
      );
  SavedMessage copyWithCompanion(MessagesCompanion data) {
    return SavedMessage(
      id: data.id.present ? data.id.value : this.id,
      chatId: data.chatId.present ? data.chatId.value : this.chatId,
      messageId: data.messageId.present ? data.messageId.value : this.messageId,
      mine: data.mine.present ? data.mine.value : this.mine,
      body: data.body.present ? data.body.value : this.body,
      sentAt: data.sentAt.present ? data.sentAt.value : this.sentAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('SavedMessage(')
          ..write('id: $id, ')
          ..write('chatId: $chatId, ')
          ..write('messageId: $messageId, ')
          ..write('mine: $mine, ')
          ..write('body: $body, ')
          ..write('sentAt: $sentAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(id, chatId, messageId, mine, body, sentAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is SavedMessage &&
          other.id == this.id &&
          other.chatId == this.chatId &&
          other.messageId == this.messageId &&
          other.mine == this.mine &&
          other.body == this.body &&
          other.sentAt == this.sentAt);
}

class MessagesCompanion extends UpdateCompanion<SavedMessage> {
  final Value<int> id;
  final Value<int> chatId;
  final Value<String> messageId;
  final Value<bool> mine;
  final Value<String> body;
  final Value<int> sentAt;
  const MessagesCompanion({
    this.id = const Value.absent(),
    this.chatId = const Value.absent(),
    this.messageId = const Value.absent(),
    this.mine = const Value.absent(),
    this.body = const Value.absent(),
    this.sentAt = const Value.absent(),
  });
  MessagesCompanion.insert({
    this.id = const Value.absent(),
    required int chatId,
    required String messageId,
    required bool mine,
    required String body,
    required int sentAt,
  }) : chatId = Value(chatId),
       messageId = Value(messageId),
       mine = Value(mine),
       body = Value(body),
       sentAt = Value(sentAt);
  static Insertable<SavedMessage> custom({
    Expression<int>? id,
    Expression<int>? chatId,
    Expression<String>? messageId,
    Expression<bool>? mine,
    Expression<String>? body,
    Expression<int>? sentAt,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (chatId != null) 'chat_id': chatId,
      if (messageId != null) 'message_id': messageId,
      if (mine != null) 'mine': mine,
      if (body != null) 'body': body,
      if (sentAt != null) 'sent_at': sentAt,
    });
  }

  MessagesCompanion copyWith({
    Value<int>? id,
    Value<int>? chatId,
    Value<String>? messageId,
    Value<bool>? mine,
    Value<String>? body,
    Value<int>? sentAt,
  }) {
    return MessagesCompanion(
      id: id ?? this.id,
      chatId: chatId ?? this.chatId,
      messageId: messageId ?? this.messageId,
      mine: mine ?? this.mine,
      body: body ?? this.body,
      sentAt: sentAt ?? this.sentAt,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (chatId.present) {
      map['chat_id'] = Variable<int>(chatId.value);
    }
    if (messageId.present) {
      map['message_id'] = Variable<String>(messageId.value);
    }
    if (mine.present) {
      map['mine'] = Variable<bool>(mine.value);
    }
    if (body.present) {
      map['body'] = Variable<String>(body.value);
    }
    if (sentAt.present) {
      map['sent_at'] = Variable<int>(sentAt.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('MessagesCompanion(')
          ..write('id: $id, ')
          ..write('chatId: $chatId, ')
          ..write('messageId: $messageId, ')
          ..write('mine: $mine, ')
          ..write('body: $body, ')
          ..write('sentAt: $sentAt')
          ..write(')'))
        .toString();
  }
}

abstract class _$HistoryDatabase extends GeneratedDatabase {
  _$HistoryDatabase(QueryExecutor e) : super(e);
  $HistoryDatabaseManager get managers => $HistoryDatabaseManager(this);
  late final $ChatsTable chats = $ChatsTable(this);
  late final $MessagesTable messages = $MessagesTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [chats, messages];
  @override
  StreamQueryUpdateRules get streamUpdateRules => const StreamQueryUpdateRules([
    WritePropagation(
      on: TableUpdateQuery.onTableName('chats', limitUpdateKind: UpdateKind.delete),
      result: [TableUpdate('messages', kind: UpdateKind.delete)],
    ),
  ]);
}

typedef $$ChatsTableCreateCompanionBuilder = ChatsCompanion Function({
  Value<int> id,
  required String serverChatId,
  required String kind,
  Value<String?> myRole,
  required String partnerGender,
  required int startedAt,
  Value<int?> endedAt,
  Value<String?> endReason,
});
typedef $$ChatsTableUpdateCompanionBuilder = ChatsCompanion Function({
  Value<int> id,
  Value<String> serverChatId,
  Value<String> kind,
  Value<String?> myRole,
  Value<String> partnerGender,
  Value<int> startedAt,
  Value<int?> endedAt,
  Value<String?> endReason,
});

final class $$ChatsTableReferences extends BaseReferences<_$HistoryDatabase, $ChatsTable, SavedChat> {
  $$ChatsTableReferences(super.$_db, super.$_table, super.$_typedResult);

  static MultiTypedResultKey<$MessagesTable, List<SavedMessage>> _messagesRefsTable(_$HistoryDatabase db) =>
      MultiTypedResultKey.fromTable(db.messages, aliasName: 'chats__id__messages__chat_id');

  $$MessagesTableProcessedTableManager get messagesRefs {
    final manager = $$MessagesTableTableManager(
      $_db,
      $_db.messages,
    ).filter((f) => f.chatId.id.sqlEquals($_itemColumn<int>('id')!));

    final cache = $_typedResult.readTableOrNull(_messagesRefsTable($_db));
    return ProcessedTableManager(manager.$state.copyWith(prefetchedData: cache));
  }
}

class $$ChatsTableFilterComposer extends Composer<_$HistoryDatabase, $ChatsTable> {
  $$ChatsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get serverChatId =>
      $composableBuilder(column: $table.serverChatId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get myRole =>
      $composableBuilder(column: $table.myRole, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get partnerGender =>
      $composableBuilder(column: $table.partnerGender, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get startedAt =>
      $composableBuilder(column: $table.startedAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get endedAt =>
      $composableBuilder(column: $table.endedAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get endReason =>
      $composableBuilder(column: $table.endReason, builder: (column) => ColumnFilters(column));

  Expression<bool> messagesRefs(Expression<bool> Function($$MessagesTableFilterComposer f) f) {
    final $$MessagesTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.messages,
      getReferencedColumn: (t) => t.chatId,
      builder: (joinBuilder, {$addJoinBuilderToRootComposer, $removeJoinBuilderFromRootComposer}) =>
          $$MessagesTableFilterComposer(
            $db: $db,
            $table: $db.messages,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer: $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$ChatsTableOrderingComposer extends Composer<_$HistoryDatabase, $ChatsTable> {
  $$ChatsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get serverChatId =>
      $composableBuilder(column: $table.serverChatId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get myRole =>
      $composableBuilder(column: $table.myRole, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get partnerGender =>
      $composableBuilder(column: $table.partnerGender, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get startedAt =>
      $composableBuilder(column: $table.startedAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get endedAt =>
      $composableBuilder(column: $table.endedAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get endReason =>
      $composableBuilder(column: $table.endReason, builder: (column) => ColumnOrderings(column));
}

class $$ChatsTableAnnotationComposer extends Composer<_$HistoryDatabase, $ChatsTable> {
  $$ChatsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id => $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get serverChatId =>
      $composableBuilder(column: $table.serverChatId, builder: (column) => column);

  GeneratedColumn<String> get kind => $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<String> get myRole =>
      $composableBuilder(column: $table.myRole, builder: (column) => column);

  GeneratedColumn<String> get partnerGender =>
      $composableBuilder(column: $table.partnerGender, builder: (column) => column);

  GeneratedColumn<int> get startedAt =>
      $composableBuilder(column: $table.startedAt, builder: (column) => column);

  GeneratedColumn<int> get endedAt => $composableBuilder(column: $table.endedAt, builder: (column) => column);

  GeneratedColumn<String> get endReason =>
      $composableBuilder(column: $table.endReason, builder: (column) => column);

  Expression<T> messagesRefs<T extends Object>(
    Expression<T> Function($$MessagesTableAnnotationComposer a) f,
  ) {
    final $$MessagesTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.id,
      referencedTable: $db.messages,
      getReferencedColumn: (t) => t.chatId,
      builder: (joinBuilder, {$addJoinBuilderToRootComposer, $removeJoinBuilderFromRootComposer}) =>
          $$MessagesTableAnnotationComposer(
            $db: $db,
            $table: $db.messages,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer: $removeJoinBuilderFromRootComposer,
          ),
    );
    return f(composer);
  }
}

class $$ChatsTableTableManager
    extends
        RootTableManager<
          _$HistoryDatabase,
          $ChatsTable,
          SavedChat,
          $$ChatsTableFilterComposer,
          $$ChatsTableOrderingComposer,
          $$ChatsTableAnnotationComposer,
          $$ChatsTableCreateCompanionBuilder,
          $$ChatsTableUpdateCompanionBuilder,
          (SavedChat, $$ChatsTableReferences),
          SavedChat,
          PrefetchHooks Function({bool messagesRefs})
        > {
  $$ChatsTableTableManager(_$HistoryDatabase db, $ChatsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$ChatsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$ChatsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () => $$ChatsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> serverChatId = const Value.absent(),
                Value<String> kind = const Value.absent(),
                Value<String?> myRole = const Value.absent(),
                Value<String> partnerGender = const Value.absent(),
                Value<int> startedAt = const Value.absent(),
                Value<int?> endedAt = const Value.absent(),
                Value<String?> endReason = const Value.absent(),
              }) => ChatsCompanion(
                id: id,
                serverChatId: serverChatId,
                kind: kind,
                myRole: myRole,
                partnerGender: partnerGender,
                startedAt: startedAt,
                endedAt: endedAt,
                endReason: endReason,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String serverChatId,
                required String kind,
                Value<String?> myRole = const Value.absent(),
                required String partnerGender,
                required int startedAt,
                Value<int?> endedAt = const Value.absent(),
                Value<String?> endReason = const Value.absent(),
              }) => ChatsCompanion.insert(
                id: id,
                serverChatId: serverChatId,
                kind: kind,
                myRole: myRole,
                partnerGender: partnerGender,
                startedAt: startedAt,
                endedAt: endedAt,
                endReason: endReason,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable<$ChatsTable, SavedChat>(table), $$ChatsTableReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: ({messagesRefs = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [if (messagesRefs) db.messages],
              addJoins: null,
              getPrefetchedDataCallback: (items) async {
                return [
                  if (messagesRefs)
                    await $_getPrefetchedDataByColumns<SavedChat, $ChatsTable, SavedMessage, $MessagesTable>(
                      currentTable: table,
                      referencedTable: $$ChatsTableReferences._messagesRefsTable(db),
                      managerFromTypedResult: (p0) => $$ChatsTableReferences(db, table, p0).messagesRefs,
                      currentColumn: 'id',
                      referencedColumn: 'chat_id',
                      typedResults: items,
                    ),
                ];
              },
            );
          },
        ),
      );
}

typedef $$ChatsTableProcessedTableManager =
    ProcessedTableManager<
      _$HistoryDatabase,
      $ChatsTable,
      SavedChat,
      $$ChatsTableFilterComposer,
      $$ChatsTableOrderingComposer,
      $$ChatsTableAnnotationComposer,
      $$ChatsTableCreateCompanionBuilder,
      $$ChatsTableUpdateCompanionBuilder,
      (SavedChat, $$ChatsTableReferences),
      SavedChat,
      PrefetchHooks Function({bool messagesRefs})
    >;
typedef $$MessagesTableCreateCompanionBuilder = MessagesCompanion Function({
  Value<int> id,
  required int chatId,
  required String messageId,
  required bool mine,
  required String body,
  required int sentAt,
});
typedef $$MessagesTableUpdateCompanionBuilder = MessagesCompanion Function({
  Value<int> id,
  Value<int> chatId,
  Value<String> messageId,
  Value<bool> mine,
  Value<String> body,
  Value<int> sentAt,
});

final class $$MessagesTableReferences
    extends BaseReferences<_$HistoryDatabase, $MessagesTable, SavedMessage> {
  $$MessagesTableReferences(super.$_db, super.$_table, super.$_typedResult);

  static $ChatsTable _chatIdTable(_$HistoryDatabase db) =>
      db.chats.createAlias('messages__chat_id__chats__id');

  $$ChatsTableProcessedTableManager get chatId {
    final $_column = $_itemColumn<int>('chat_id')!;

    final manager = $$ChatsTableTableManager($_db, $_db.chats).filter((f) => f.id.sqlEquals($_column));
    final item = $_typedResult.readTableOrNull(_chatIdTable($_db));
    if (item == null) return manager;
    return ProcessedTableManager(manager.$state.copyWith(prefetchedData: [item]));
  }
}

class $$MessagesTableFilterComposer extends Composer<_$HistoryDatabase, $MessagesTable> {
  $$MessagesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get messageId =>
      $composableBuilder(column: $table.messageId, builder: (column) => ColumnFilters(column));

  ColumnFilters<bool> get mine =>
      $composableBuilder(column: $table.mine, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get body =>
      $composableBuilder(column: $table.body, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get sentAt =>
      $composableBuilder(column: $table.sentAt, builder: (column) => ColumnFilters(column));

  $$ChatsTableFilterComposer get chatId {
    final $$ChatsTableFilterComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.chatId,
      referencedTable: $db.chats,
      getReferencedColumn: (t) => t.id,
      builder: (joinBuilder, {$addJoinBuilderToRootComposer, $removeJoinBuilderFromRootComposer}) =>
          $$ChatsTableFilterComposer(
            $db: $db,
            $table: $db.chats,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer: $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$MessagesTableOrderingComposer extends Composer<_$HistoryDatabase, $MessagesTable> {
  $$MessagesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get messageId =>
      $composableBuilder(column: $table.messageId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<bool> get mine =>
      $composableBuilder(column: $table.mine, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get body =>
      $composableBuilder(column: $table.body, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get sentAt =>
      $composableBuilder(column: $table.sentAt, builder: (column) => ColumnOrderings(column));

  $$ChatsTableOrderingComposer get chatId {
    final $$ChatsTableOrderingComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.chatId,
      referencedTable: $db.chats,
      getReferencedColumn: (t) => t.id,
      builder: (joinBuilder, {$addJoinBuilderToRootComposer, $removeJoinBuilderFromRootComposer}) =>
          $$ChatsTableOrderingComposer(
            $db: $db,
            $table: $db.chats,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer: $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$MessagesTableAnnotationComposer extends Composer<_$HistoryDatabase, $MessagesTable> {
  $$MessagesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id => $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get messageId =>
      $composableBuilder(column: $table.messageId, builder: (column) => column);

  GeneratedColumn<bool> get mine => $composableBuilder(column: $table.mine, builder: (column) => column);

  GeneratedColumn<String> get body => $composableBuilder(column: $table.body, builder: (column) => column);

  GeneratedColumn<int> get sentAt => $composableBuilder(column: $table.sentAt, builder: (column) => column);

  $$ChatsTableAnnotationComposer get chatId {
    final $$ChatsTableAnnotationComposer composer = $composerBuilder(
      composer: this,
      getCurrentColumn: (t) => t.chatId,
      referencedTable: $db.chats,
      getReferencedColumn: (t) => t.id,
      builder: (joinBuilder, {$addJoinBuilderToRootComposer, $removeJoinBuilderFromRootComposer}) =>
          $$ChatsTableAnnotationComposer(
            $db: $db,
            $table: $db.chats,
            $addJoinBuilderToRootComposer: $addJoinBuilderToRootComposer,
            joinBuilder: joinBuilder,
            $removeJoinBuilderFromRootComposer: $removeJoinBuilderFromRootComposer,
          ),
    );
    return composer;
  }
}

class $$MessagesTableTableManager
    extends
        RootTableManager<
          _$HistoryDatabase,
          $MessagesTable,
          SavedMessage,
          $$MessagesTableFilterComposer,
          $$MessagesTableOrderingComposer,
          $$MessagesTableAnnotationComposer,
          $$MessagesTableCreateCompanionBuilder,
          $$MessagesTableUpdateCompanionBuilder,
          (SavedMessage, $$MessagesTableReferences),
          SavedMessage,
          PrefetchHooks Function({bool chatId})
        > {
  $$MessagesTableTableManager(_$HistoryDatabase db, $MessagesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$MessagesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$MessagesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () => $$MessagesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<int> chatId = const Value.absent(),
                Value<String> messageId = const Value.absent(),
                Value<bool> mine = const Value.absent(),
                Value<String> body = const Value.absent(),
                Value<int> sentAt = const Value.absent(),
              }) => MessagesCompanion(
                id: id,
                chatId: chatId,
                messageId: messageId,
                mine: mine,
                body: body,
                sentAt: sentAt,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required int chatId,
                required String messageId,
                required bool mine,
                required String body,
                required int sentAt,
              }) => MessagesCompanion.insert(
                id: id,
                chatId: chatId,
                messageId: messageId,
                mine: mine,
                body: body,
                sentAt: sentAt,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$MessagesTable, SavedMessage>(table),
                  $$MessagesTableReferences(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: ({chatId = false}) {
            return PrefetchHooks(
              db: db,
              explicitlyWatchedTables: [],
              addJoins:
                  <
                    T extends TableManagerState<
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic,
                      dynamic
                    >
                  >(state) {
                    if (chatId) {
                      state = state.withJoin(
                        currentTable: table,
                        currentColumn: table.chatId,
                        referencedTable: $$MessagesTableReferences._chatIdTable(db),
                        referencedColumn: $$MessagesTableReferences._chatIdTable(db).id,
                      ) as T;
                    }

                    return state;
                  },
              getPrefetchedDataCallback: (items) async {
                return [];
              },
            );
          },
        ),
      );
}

typedef $$MessagesTableProcessedTableManager =
    ProcessedTableManager<
      _$HistoryDatabase,
      $MessagesTable,
      SavedMessage,
      $$MessagesTableFilterComposer,
      $$MessagesTableOrderingComposer,
      $$MessagesTableAnnotationComposer,
      $$MessagesTableCreateCompanionBuilder,
      $$MessagesTableUpdateCompanionBuilder,
      (SavedMessage, $$MessagesTableReferences),
      SavedMessage,
      PrefetchHooks Function({bool chatId})
    >;

class $HistoryDatabaseManager {
  final _$HistoryDatabase _db;
  $HistoryDatabaseManager(this._db);
  $$ChatsTableTableManager get chats => $$ChatsTableTableManager(_db, _db.chats);
  $$MessagesTableTableManager get messages => $$MessagesTableTableManager(_db, _db.messages);
}
