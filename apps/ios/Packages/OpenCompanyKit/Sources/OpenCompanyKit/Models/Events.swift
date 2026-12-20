import Foundation

public struct WorkspaceEvent: Decodable, Sendable {
    public enum Change: Sendable {
        case message(Message)
        case channel(id: String)
        case channels
        case members
        case memberRemoved(userId: String)
        case issue(id: String)
        case issueDeleted(id: String)
        case projects
        case teams
        case labels
        case favorites
        case inbox
        case documents
        case workspace
        case calls
        case other
    }

    public var seq: Int
    public var actorId: String?
    public var type: String
    public var change: Change

    private enum Keys: String, CodingKey {
        case seq, actorId, type, data
    }

    private struct MessageData: Decodable {
        var message: Message
    }

    private struct ChannelData: Decodable {
        var channelId: String
    }

    private struct MemberData: Decodable {
        var userId: String
    }

    private struct IssueData: Decodable {
        var issueId: String
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: Keys.self)
        seq = try container.decode(Int.self, forKey: .seq)
        actorId = try container.decodeIfPresent(String.self, forKey: .actorId)
        type = try container.decode(String.self, forKey: .type)
        change = try Self.change(for: type, in: container)
    }

    private static func change(for type: String, in container: KeyedDecodingContainer<Keys>) throws -> Change {
        switch type {
        case "message.created", "message.updated", "message.deleted", "reaction.added", "reaction.removed":
            return .message(try container.decode(MessageData.self, forKey: .data).message)
        case "channel.read", "channel.unread", "channel.updated", "channel.archived":
            return .channel(id: try container.decode(ChannelData.self, forKey: .data).channelId)
        case "channel.created", "channel.member_joined", "channel.member_left", "category.changed":
            return .channels
        case "member.removed":
            return .memberRemoved(userId: try container.decode(MemberData.self, forKey: .data).userId)
        case "member.joined", "member.role_changed", "member.updated":
            return .members
        case "issue.created", "issue.updated":
            return .issue(id: try container.decode(IssueData.self, forKey: .data).issueId)
        case "issue.deleted":
            return .issueDeleted(id: try container.decode(IssueData.self, forKey: .data).issueId)
        case "project.created", "project.updated", "project.deleted":
            return .projects
        case "team.created", "team.updated", "cycle.changed":
            return .teams
        case "label.created", "label.deleted":
            return .labels
        case "favorite.changed":
            return .favorites
        case "notification.created", "notification.read", "mention.read":
            return .inbox
        case "document.created", "document.updated", "document.deleted":
            return .documents
        case "workspace.updated":
            return .workspace
        case "call.started", "call.updated", "call.ended":
            return .calls
        default:
            return .other
        }
    }
}

public enum LiveSignal: Sendable {
    case presence(online: Set<String>)
    case typing(Typist)
    case stream(StreamedText)
}

public struct Typist: Hashable, Sendable, Decodable {
    public var channelId: String
    public var threadId: String?
    public var userId: String
    public var status: String?
}

public struct StreamedText: Hashable, Sendable, Decodable {
    public var messageId: String
    public var channelId: String
    public var threadId: String?
    public var body: String
    public var streaming: Bool
}

public enum StreamItem: Sendable {
    case event(WorkspaceEvent)
    case signal(LiveSignal)
    case ignored
}

extension StreamItem: Decodable {
    private enum Keys: String, CodingKey {
        case type, data, seq
    }

    private struct Presence: Decodable {
        var online: [String]
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: Keys.self)
        if container.contains(.seq) {
            self = .event(try WorkspaceEvent(from: decoder))
            return
        }
        switch try container.decode(String.self, forKey: .type) {
        case "presence":
            self = .signal(.presence(online: Set(try container.decode(Presence.self, forKey: .data).online)))
        case "typing":
            self = .signal(.typing(try container.decode(Typist.self, forKey: .data)))
        case "stream":
            self = .signal(.stream(try container.decode(StreamedText.self, forKey: .data)))
        default:
            self = .ignored
        }
    }
}
