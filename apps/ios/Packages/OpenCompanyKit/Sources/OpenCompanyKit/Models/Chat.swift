import Foundation

public enum ChannelKind: String, OpenEnum {
    case `public`, `private`, direct, issue, document, call, unknown
}

public struct Channel: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var kind: ChannelKind
    public var name: String?
    public var topic: String
    public var categoryId: String?
    public var position: String?
    public var archivedAt: Date?
    public var createdAt: Date
    public var joined: Bool
    public var muted: Bool
    public var hidden: Bool
    public var lastMessageId: String?
    public var participantIds: [String]
    public var lastReadMessageId: String?
    public var unreadCount: Int
    public var mentionCount: Int

    public var isConversation: Bool {
        kind == .public || kind == .private || kind == .direct
    }

    public var isUnread: Bool {
        !muted && unreadCount > 0
    }
}

public struct Attachment: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var contentType: String
    public var size: Int
    public var width: Int?
    public var height: Int?

    public var isImage: Bool {
        contentType.hasPrefix("image/") && width != nil && height != nil
    }
}

public struct Reaction: Codable, Hashable, Sendable {
    public var emoji: String
    public var userIds: [String]
}

public struct MessageWebhook: Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var avatarUrl: String?
}

public struct MessageCall: Codable, Hashable, Sendable {
    public var id: String
    public var startedAt: Date
    public var endedAt: Date?
    public var participantIds: [String]
}

public struct Message: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var channelId: String
    public var threadId: String?
    public var alsoInChannel: Bool
    public var threadPreview: String?
    public var authorId: String?
    public var webhook: MessageWebhook?
    public var call: MessageCall?
    public var body: String
    public var streaming: Bool
    public var replyCount: Int
    public var lastReplyAt: Date?
    public var replierIds: [String]
    public var mentions: [String]
    public var attachments: [Attachment]
    public var reactions: [Reaction]
    public var editedAt: Date?
    public var deletedAt: Date?
    public var createdAt: Date

    public var isDeleted: Bool { deletedAt != nil }

    public var showsInChannel: Bool { threadId == nil || alsoInChannel }

    public func mentions(_ userId: String) -> Bool {
        mentions.contains(userId)
    }
}

public struct ChannelCategory: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var name: String
    public var position: String
}
