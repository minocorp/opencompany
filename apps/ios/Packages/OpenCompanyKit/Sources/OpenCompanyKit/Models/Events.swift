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
        case cycles(teamId: String)
        case labels
        case favorites
        case inbox
        case documents
        case workspace
        case bots
        case ephemeral(id: String, channelId: String)
        case ephemeralDeleted(id: String, channelId: String)
        case call(id: String)
        case callDeclined(id: String, userId: String)
        case callKnocked(requestId: String)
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

    private struct TeamData: Decodable {
        var teamId: String
    }

    private struct EphemeralData: Decodable {
        var ephemeralId: String
        var channelId: String
    }

    private struct CallData: Decodable {
        var callId: String
        var userId: String?
    }

    private struct KnockData: Decodable {
        var requestId: String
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
        case "team.created", "team.updated":
            return .teams
        case "cycle.changed":
            return .cycles(teamId: try container.decode(TeamData.self, forKey: .data).teamId)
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
        case "bot.created", "bot.updated", "bot.deleted":
            return .bots
        case "ephemeral.created":
            let data = try container.decode(EphemeralData.self, forKey: .data)
            return .ephemeral(id: data.ephemeralId, channelId: data.channelId)
        case "ephemeral.deleted":
            let data = try container.decode(EphemeralData.self, forKey: .data)
            return .ephemeralDeleted(id: data.ephemeralId, channelId: data.channelId)
        case "call.started", "call.updated", "call.ended":
            return .call(id: try container.decode(CallData.self, forKey: .data).callId)
        case "call.declined":
            let data = try container.decode(CallData.self, forKey: .data)
            return .callDeclined(id: data.callId, userId: data.userId ?? "")
        case "call.knocked":
            return .callKnocked(requestId: try container.decode(KnockData.self, forKey: .data).requestId)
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
