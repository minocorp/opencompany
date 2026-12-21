import Foundation

public struct PushMessage: Codable, Hashable, Sendable {
    public var title: String
    public var body: String
    public var url: String?
    public var tag: String?
    public var event: PushEvent?
    public var badge: Int?

    private enum Keys: String, CodingKey {
        case title, body, url, tag, event, badge
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: Keys.self)
        title = try container.decode(String.self, forKey: .title)
        body = try container.decode(String.self, forKey: .body)
        url = try container.decodeIfPresent(String.self, forKey: .url)
        tag = try container.decodeIfPresent(String.self, forKey: .tag)
        event = try? container.decodeIfPresent(PushEvent.self, forKey: .event)
        badge = try? container.decodeIfPresent(Int.self, forKey: .badge)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: Keys.self)
        try container.encode(title, forKey: .title)
        try container.encode(body, forKey: .body)
        try container.encodeIfPresent(url, forKey: .url)
        try container.encodeIfPresent(tag, forKey: .tag)
        try container.encodeIfPresent(event, forKey: .event)
        try container.encodeIfPresent(badge, forKey: .badge)
    }
}

public struct PushPerson: Codable, Hashable, Sendable {
    public var id: String?
    public var name: String
}

public enum PushEvent: Codable, Hashable, Sendable {
    public struct MessageEvent: Codable, Hashable, Sendable {
        public struct Place: Codable, Hashable, Sendable {
            public var name: String?
            public var kind: ChannelKind
        }

        public var workspaceId: String
        public var channelId: String
        public var threadId: String?
        public var messageId: String
        public var author: PushPerson
        public var channel: Place
        public var preview: String
    }

    public struct CommentEvent: Codable, Hashable, Sendable {
        public var workspaceId: String
        public var channelId: String
        public var threadId: String?
        public var messageId: String
        public var author: PushPerson
        public var preview: String
        public var title: String
        public var issueId: String?
        public var identifier: String?
        public var documentId: String?
    }

    public struct AssignmentEvent: Codable, Hashable, Sendable {
        public var workspaceId: String
        public var issueId: String
        public var identifier: String
        public var title: String
        public var actor: PushPerson
    }

    public struct CallEvent: Codable, Hashable, Sendable {
        public var workspaceId: String
        public var callId: String
        public var channelId: String
        public var caller: PushPerson
    }

    case message(MessageEvent)
    case comment(CommentEvent)
    case assignment(AssignmentEvent)
    case call(CallEvent)
    case unknown

    private enum Keys: String, CodingKey {
        case type
    }

    public init(from decoder: any Decoder) throws {
        let type = try decoder.container(keyedBy: Keys.self).decode(String.self, forKey: .type)
        switch type {
        case "message": self = .message(try MessageEvent(from: decoder))
        case "comment": self = .comment(try CommentEvent(from: decoder))
        case "assignment": self = .assignment(try AssignmentEvent(from: decoder))
        case "call": self = .call(try CallEvent(from: decoder))
        default: self = .unknown
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: Keys.self)
        switch self {
        case .message(let event):
            try container.encode("message", forKey: .type)
            try event.encode(to: encoder)
        case .comment(let event):
            try container.encode("comment", forKey: .type)
            try event.encode(to: encoder)
        case .assignment(let event):
            try container.encode("assignment", forKey: .type)
            try event.encode(to: encoder)
        case .call(let event):
            try container.encode("call", forKey: .type)
            try event.encode(to: encoder)
        case .unknown:
            try container.encode("unknown", forKey: .type)
        }
    }

    public var workspaceId: String? {
        switch self {
        case .message(let event): event.workspaceId
        case .comment(let event): event.workspaceId
        case .assignment(let event): event.workspaceId
        case .call(let event): event.workspaceId
        case .unknown: nil
        }
    }
}

public struct PushPresentation: Hashable, Sendable {
    public enum Category: String, Sendable {
        case message, issue
    }

    public var title: String
    public var subtitle: String
    public var body: String
    public var thread: String?
    public var category: Category?
    public var sender: PushPerson?
    public var group: String?

    public init(_ message: PushMessage) {
        title = message.title
        subtitle = ""
        body = message.body
        thread = message.tag
        switch message.event {
        case .message(let event):
            sender = event.author
            thread = event.threadId ?? event.channelId
            category = .message
            if event.channel.kind == .direct {
                title = event.author.name
                body = event.preview
                group = event.channel.name
            } else {
                let place = "#\(event.channel.name ?? "")"
                title = event.threadId == nil ? place : String(localized: "Thread in \(place)")
                body = String(localized: "\(event.author.name): \(event.preview)")
                group = place
            }
        case .comment(let event):
            sender = event.author
            thread = event.issueId ?? event.documentId ?? event.channelId
            category = .message
            title = [event.identifier, event.title].compactMap(\.self).joined(separator: " ")
            body = String(localized: "\(event.author.name): \(event.preview)")
            group = title
        case .assignment(let event):
            sender = event.actor
            thread = event.issueId
            category = .issue
            title = "\(event.identifier) \(event.title)"
            body = String(localized: "\(event.actor.name) assigned this to you")
        case .call(let event):
            sender = event.caller
            thread = event.callId
            title = event.caller.name
            body = String(localized: "Incoming call")
        case .unknown, nil:
            break
        }
    }
}

public struct PushTarget: Hashable, Sendable {
    public var accountId: String
    public var workspaceId: String?
    public var channelId: String?
    public var threadId: String?
    public var messageId: String?
    public var link: URL?

    public init(_ push: ReceivedPush) {
        accountId = push.account.id
        workspaceId = push.message.event?.workspaceId
        link = push.link
        switch push.message.event {
        case .message(let event):
            channelId = event.channelId
            threadId = event.threadId
            messageId = event.messageId
        case .comment(let event):
            channelId = event.channelId
            threadId = event.threadId
            messageId = event.messageId
        case .call(let event):
            channelId = event.channelId
        case .assignment, .unknown, nil:
            break
        }
    }

    public init?(userInfo: [AnyHashable: Any]) {
        guard let accountId = userInfo["account"] as? String else { return nil }
        self.accountId = accountId
        workspaceId = userInfo["workspace"] as? String
        channelId = userInfo["channel"] as? String
        threadId = userInfo["thread"] as? String
        messageId = userInfo["message"] as? String
        link = (userInfo["url"] as? String).flatMap(URL.init(string:))
    }

    public var userInfo: [String: String] {
        var info = ["account": accountId]
        info["workspace"] = workspaceId
        info["channel"] = channelId
        info["thread"] = threadId
        info["message"] = messageId
        info["url"] = link?.absoluteString
        return info
    }
}
