/// The four conversation types. [wire] is the value used in docs/protocol.md.
enum ChatKind {
  venting('venting'),
  opinion('opinion'),
  boredom('boredom'),
  advice('advice');

  const ChatKind(this.wire);
  final String wire;

  /// The two roles of this kind, in the order the role sheet shows them. Boredom has none.
  List<ChatRole> get roles => switch (this) {
    ChatKind.venting => const [ChatRole.venter, ChatRole.listener],
    ChatKind.opinion => const [ChatRole.seeker, ChatRole.giver],
    ChatKind.advice => const [ChatRole.seeker, ChatRole.giver],
    ChatKind.boredom => const [],
  };

  bool get hasRoles => roles.isNotEmpty;

  static ChatKind? fromWire(Object? value) {
    for (final kind in values) {
      if (kind.wire == value) return kind;
    }
    return null;
  }
}

enum ChatRole {
  listener('listener'),
  venter('venter'),
  giver('giver'),
  seeker('seeker');

  const ChatRole(this.wire);
  final String wire;

  /// The role the partner has when I have this one.
  ChatRole get complement => switch (this) {
    ChatRole.listener => ChatRole.venter,
    ChatRole.venter => ChatRole.listener,
    ChatRole.giver => ChatRole.seeker,
    ChatRole.seeker => ChatRole.giver,
  };

  static ChatRole? fromWire(Object? value) {
    for (final role in values) {
      if (role.wire == value) return role;
    }
    return null;
  }
}

/// The optional gender badge. It is the only thing a partner ever sees about a user.
enum Gender {
  male('male'),
  female('female'),
  unspecified('unspecified');

  const Gender(this.wire);
  final String wire;

  static Gender? fromWire(Object? value) {
    for (final gender in values) {
      if (gender.wire == value) return gender;
    }
    return null;
  }
}
