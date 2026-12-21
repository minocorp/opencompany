import Foundation

public struct Call: Codable, Hashable, Sendable, Identifiable {
    public struct Participant: Codable, Hashable, Sendable, Identifiable {
        public var userId: String
        public var name: String
        public var avatarUrl: String?
        public var guest: Bool
        public var bot: Bool
        public var present: Bool

        public var id: String { userId }
    }

    public struct Seat: Codable, Hashable, Sendable, Identifiable {
        public var botId: String
        public var name: String
        public var invitedBy: String?
        public var listening: Bool
        public var muted: Bool

        public var id: String { botId }
    }

    public var id: String
    public var workspaceId: String
    public var channelId: String?
    public var linkId: String?
    public var title: String?
    public var startedBy: String?
    public var startedAt: Date
    public var endedAt: Date?
    public var cardMessageId: String?
    public var messageCount: Int
    public var participants: [Participant]
    public var bots: [Seat]
    public var transcribing: Bool

    public var isLive: Bool { endedAt == nil }

    public var present: [Participant] { participants.filter(\.present) }

    public func joined(_ userId: String) -> Bool {
        participants.contains { $0.userId == userId }
    }
}

public struct CallGrant: Codable, Hashable, Sendable {
    public var url: String
    public var token: String
}

public struct CallRequest: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var userId: String
    public var name: String
    public var createdAt: Date
}

public struct CallLink: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var code: String
    public var title: String
    public var guestsAllowed: Bool
    public var createdBy: String?
    public var createdAt: Date
    public var activeCallId: String?
}

public struct CallInvitation: Codable, Hashable, Sendable {
    public enum Status: String, Codable, Sendable {
        case accepted, declined, unavailable
    }

    public var status: Status
}

public struct CallsAvailability: Codable, Hashable, Sendable {
    public var available: Bool
}
