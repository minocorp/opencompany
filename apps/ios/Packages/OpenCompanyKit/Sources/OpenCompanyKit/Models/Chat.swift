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
    public var createdBy: String?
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

    public var isArchived: Bool { archivedAt != nil }
}

public struct Attachment: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var contentType: String
    public var size: Int
    public var width: Int?
    public var height: Int?

    public var isImage: Bool {
        Self.imageTypes.contains(contentType)
    }

    public var isVideo: Bool {
        Self.videoTypes.contains(contentType)
    }

    static let imageTypes: Set = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/heic"]
    static let videoTypes: Set = ["video/mp4", "video/quicktime", "video/x-m4v"]

    public var aspectRatio: Double? {
        guard let width, let height, width > 0, height > 0 else { return nil }
        return Double(width) / Double(height)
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
    public var presentIds: [String]?
    public var messageCount: Int?

    public var isLive: Bool { endedAt == nil }
}

public struct ToolUse: Codable, Hashable, Sendable {
    public var id: String
    public var userId: String
    public var tool: String
}

public struct MessageApp: Codable, Hashable, Sendable {
    public var resourceUri: String
    public var toolInput: JSONValue?
    public var toolResult: JSONValue?
}

public struct Message: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var channelId: String
    public var threadId: String?
    public var alsoInChannel: Bool
    public var threadPreview: String?
    public var authorId: String?
    public var webhook: MessageWebhook?
    public var toolUse: ToolUse?
    public var call: MessageCall?
    public var runId: String?
    public var body: String
    public var ui: BotUI?
    public var app: MessageApp?
    public var streaming: Bool
    public var interrupted: Bool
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

public struct Ephemeral: Codable, Hashable, Sendable, Identifiable {
    public static let lifetime: TimeInterval = 24 * 60 * 60

    public var id: String
    public var channelId: String
    public var threadId: String?
    public var authorId: String
    public var toolUse: ToolUse?
    public var body: String
    public var ui: BotUI?
    public var createdAt: Date

    public var isExpired: Bool { createdAt.addingTimeInterval(Self.lifetime) < .now }
}

public struct ChannelMember: Codable, Hashable, Sendable, Identifiable {
    public var userId: String
    public var kind: MemberKind
    public var name: String
    public var joinedAt: Date

    public var id: String { userId }
}

public struct ChannelCategory: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var name: String
    public var position: String
}
