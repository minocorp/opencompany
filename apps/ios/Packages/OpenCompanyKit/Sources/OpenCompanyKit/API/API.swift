import Foundation

public struct ServerOptions: Codable, Hashable, Sendable {
    public var mobile: Bool?
    public var maxUploadBytes: Int?
    public var pageEditor: Int?

    public var supportsApp: Bool { mobile == true }

    public var supportsPageEditor: Bool { (pageEditor ?? 0) >= 1 }

    public var uploadLimit: Int { maxUploadBytes ?? Self.defaultUploadLimit }

    public static let defaultUploadLimit = 50 * 1024 * 1024

    public static func cached(for accountId: String) -> ServerOptions? {
        AppGroup.defaults.data(forKey: key(for: accountId)).flatMap { try? JSONDecoder().decode(ServerOptions.self, from: $0) }
    }

    static func key(for accountId: String) -> String {
        "options.\(accountId)"
    }
}

public struct AppSession: Codable, Hashable, Sendable {
    public struct User: Codable, Hashable, Sendable {
        public var id: String
        public var name: String
        public var email: String?
    }

    public var token: String
    public var expiresAt: Date
    public var user: User
}

public struct InvitationPreview: Codable, Hashable, Sendable {
    public struct Place: Codable, Hashable, Sendable {
        public var name: String
        public var slug: String
    }

    public var workspace: Place
    public var role: Role
    public var expiresAt: Date
}

public struct Invitation: Codable, Hashable, Sendable {
    public var token: String
    public var expiresAt: Date
}

public struct InvitationAcceptance: Codable, Hashable, Sendable {
    public var workspaceId: String
    public var role: Role
}

public struct Count: Codable, Hashable, Sendable {
    public var count: Int
}

public struct PushKey: Codable, Hashable, Sendable {
    public var publicKey: String
}

public enum InboxFilter: String, Sendable {
    case unread, all
}

public struct IssueQuery: Hashable, Sendable {
    public var teamId: String?
    public var assigneeId: String?
    public var creatorId: String?
    public var projectId: String?
    public var cycleId: String?
    public var categories: [StatusCategory] = []
    public var text: String?
    public var limit = 200

    public init(
        teamId: String? = nil,
        assigneeId: String? = nil,
        creatorId: String? = nil,
        projectId: String? = nil,
        cycleId: String? = nil,
        categories: [StatusCategory] = [],
        text: String? = nil
    ) {
        self.teamId = teamId
        self.assigneeId = assigneeId
        self.creatorId = creatorId
        self.projectId = projectId
        self.cycleId = cycleId
        self.categories = categories
        self.text = text
    }
}

public enum API {
    public static let options = Endpoint<ServerOptions>(.get, "/auth/options")

    public static func redeem(code: String, verifier: String) -> Endpoint<AppSession> {
        Endpoint(.post, "/auth/mobile", body: ["code": code, "verifier": verifier])
    }

    public static let signOut = Endpoint<Empty>(.post, "/auth/sign-out")

    public static let me = Endpoint<Me>(.get, "/api/users/me")

    public static let workspaces = Endpoint<[Workspace]>(.get, "/api/workspaces")

    public static func members(_ workspaceId: String) -> Endpoint<[Member]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/members")
    }

    public static func previewInvitation(_ token: String) -> Endpoint<InvitationPreview> {
        Endpoint(.post, "/api/invitations/preview", body: ["token": token])
    }

    public static func acceptInvitation(_ token: String) -> Endpoint<InvitationAcceptance> {
        Endpoint(.post, "/api/invitations/accept", body: ["token": token])
    }

    public static func invite(to workspaceId: String) -> Endpoint<Invitation> {
        Endpoint(.post, "/api/workspaces/\(workspaceId)/invitations", body: ["role": "member"])
    }

    public static func channels(_ workspaceId: String) -> Endpoint<[Channel]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/channels")
    }

    public static func channel(_ channelId: String) -> Endpoint<Channel> {
        Endpoint(.get, "/api/channels/\(channelId)")
    }

    public static func categories(_ workspaceId: String) -> Endpoint<[ChannelCategory]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/categories")
    }

    public static func openDirect(_ workspaceId: String, with userIds: [String]) -> Endpoint<Channel> {
        Endpoint(.post, "/api/workspaces/\(workspaceId)/direct", body: ["userIds": userIds])
    }

    public static func join(_ channelId: String) -> Endpoint<Empty> {
        Endpoint(.post, "/api/channels/\(channelId)/join")
    }

    public static func markRead(_ channelId: String, through messageId: String?) -> Endpoint<Empty> {
        Endpoint(.post, "/api/channels/\(channelId)/read", body: present(["messageId": messageId]))
    }

    public static func typing(_ channelId: String, threadId: String?) -> Endpoint<Empty> {
        Endpoint(.post, "/api/channels/\(channelId)/typing", body: present(["threadId": threadId]))
    }

    public static func messages(_ channelId: String, before: String? = nil, limit: Int = 50) -> Endpoint<[Message]> {
        Endpoint(.get, "/api/channels/\(channelId)/messages", query: [("before", before), ("limit", String(limit))])
    }

    public static func replies(_ messageId: String, after: String? = nil, limit: Int = 100) -> Endpoint<[Message]> {
        Endpoint(.get, "/api/messages/\(messageId)/replies", query: [("after", after), ("limit", String(limit))])
    }

    public static func message(_ messageId: String) -> Endpoint<Message> {
        Endpoint(.get, "/api/messages/\(messageId)")
    }

    public static func send(_ draft: Draft) -> Endpoint<Message> {
        struct Body: Encodable {
            var id: String
            var body: String
            var threadId: String?
            var alsoInChannel: Bool?
            var fileIds: [String]?
        }
        let fileIds = draft.attachments.compactMap(\.fileId)
        return Endpoint(
            .post,
            "/api/channels/\(draft.channelId)/messages",
            body: Body(
                id: draft.id,
                body: draft.body,
                threadId: draft.threadId,
                alsoInChannel: draft.alsoInChannel ? true : nil,
                fileIds: fileIds.isEmpty ? nil : fileIds
            )
        )
    }

    public static func edit(_ messageId: String, body: String) -> Endpoint<Message> {
        Endpoint(.patch, "/api/messages/\(messageId)", body: ["body": body])
    }

    public static func delete(_ messageId: String) -> Endpoint<Empty> {
        Endpoint(.delete, "/api/messages/\(messageId)")
    }

    public static func react(_ messageId: String, with emoji: String) -> Endpoint<Message> {
        Endpoint(.post, "/api/messages/\(messageId)/reactions", body: ["emoji": emoji])
    }

    public static func unreact(_ messageId: String, with emoji: String) -> Endpoint<Message> {
        Endpoint(.delete, "/api/messages/\(messageId)/reactions/\(emoji)")
    }

    public static func inbox(_ workspaceId: String, filter: InboxFilter, before: String? = nil, limit: Int = 50) -> Endpoint<[InboxItem]> {
        Endpoint(
            .get,
            "/api/workspaces/\(workspaceId)/inbox",
            query: [("status", filter.rawValue), ("before", before), ("limit", String(limit))]
        )
    }

    public static func unreadInbox(_ workspaceId: String) -> Endpoint<Count> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/inbox/unread")
    }

    public static func markInboxRead(_ workspaceId: String, ids: [String]? = nil) -> Endpoint<Empty> {
        struct Body: Encodable {
            var notificationIds: [String]?
        }
        return Endpoint(.post, "/api/workspaces/\(workspaceId)/inbox/read", body: Body(notificationIds: ids))
    }

    public static func searchMessages(_ workspaceId: String, text: String, limit: Int = 30) -> Endpoint<[Message]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/search/messages", query: [("query", text), ("limit", String(limit))])
    }

    public static func searchDocuments(_ workspaceId: String, text: String, limit: Int = 20) -> Endpoint<[Page]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/search/documents", query: [("query", text), ("limit", String(limit))])
    }

    public static func teams(_ workspaceId: String) -> Endpoint<[Team]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/teams")
    }

    public static func labels(_ workspaceId: String) -> Endpoint<[IssueLabel]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/labels")
    }

    public static func projects(_ workspaceId: String) -> Endpoint<[Project]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/projects")
    }

    public static func issues(_ workspaceId: String, _ query: IssueQuery) -> Endpoint<[Issue]> {
        var items: [(String, String?)] = [
            ("teamId", query.teamId),
            ("assigneeId", query.assigneeId),
            ("creatorId", query.creatorId),
            ("projectId", query.projectId),
            ("cycleId", query.cycleId),
            ("query", query.text),
            ("limit", String(query.limit)),
        ]
        items += query.categories.map { ("categories[]", $0.rawValue) }
        return Endpoint(.get, "/api/workspaces/\(workspaceId)/issues", query: items)
    }

    public static func issue(_ issueId: String) -> Endpoint<Issue> {
        Endpoint(.get, "/api/issues/\(issueId)")
    }

    public static func issue(_ workspaceId: String, identifier: String) -> Endpoint<Issue> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/issues/\(identifier)")
    }

    public static func activity(_ issueId: String) -> Endpoint<[IssueActivity]> {
        Endpoint(.get, "/api/issues/\(issueId)/activity")
    }

    public static func update(_ issueId: String, _ change: IssueChange) -> Endpoint<Issue> {
        Endpoint(.patch, "/api/issues/\(issueId)", body: change.fields)
    }

    public static func createIssue(in teamId: String, _ change: IssueChange) -> Endpoint<Issue> {
        Endpoint(.post, "/api/teams/\(teamId)/issues", body: change.fields).idempotent()
    }

    public static func documents(_ workspaceId: String) -> Endpoint<[Page]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/documents")
    }

    public static func document(_ documentId: String) -> Endpoint<Page> {
        Endpoint(.get, "/api/documents/\(documentId)")
    }

    public static func favorites(_ workspaceId: String) -> Endpoint<[Favorite]> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/favorites")
    }

    public static func favorite(_ target: FavoriteTarget) -> Endpoint<Favorite> {
        switch target {
        case .channel(let id): Endpoint(.post, "/api/favorites", body: ["channelId": id])
        case .document(let id): Endpoint(.post, "/api/favorites", body: ["documentId": id])
        case .issue(let id): Endpoint(.post, "/api/favorites", body: ["issueId": id])
        }
    }

    public static func unfavorite(_ favoriteId: String) -> Endpoint<Empty> {
        Endpoint(.delete, "/api/favorites/\(favoriteId)")
    }

    public static let pushKey = Endpoint<PushKey>(.get, "/api/notifications/push-key")

    public static func subscribe(endpoint: URL, keys: PushSubscriptionKeys, purpose: PushPurpose = .alerts) -> Endpoint<Empty> {
        struct Body: Encodable {
            var endpoint: String
            var keys: PushSubscriptionKeys
            var purpose: PushPurpose
        }
        return Endpoint(
            .post,
            "/api/notifications/subscriptions",
            body: Body(endpoint: endpoint.absoluteString, keys: keys, purpose: purpose)
        )
    }

    public static func unsubscribe(endpoint: URL) -> Endpoint<Empty> {
        Endpoint(.delete, "/api/notifications/subscriptions", body: ["endpoint": endpoint.absoluteString])
    }

    static func present(_ fields: [String: String?]) -> [String: String] {
        fields.compactMapValues(\.self)
    }

    public static func events(_ workspaceId: String, after cursor: Int?) -> Endpoint<StreamItem> {
        Endpoint(.get, "/api/workspaces/\(workspaceId)/events/stream", query: [("after", cursor.map(String.init))])
    }
}

public enum FavoriteTarget: Hashable, Sendable {
    case channel(String)
    case document(String)
    case issue(String)
}

public enum PushPurpose: String, Codable, Sendable {
    case alerts, calls
}

public struct PushSubscriptionKeys: Codable, Hashable, Sendable {
    public var p256dh: String
    public var auth: String
}

public struct IssueChange: Sendable {
    var fields: [String: JSONValue] = [:]

    public init() {}

    public var isEmpty: Bool { fields.isEmpty }

    public func title(_ value: String) -> Self { with("title", .string(value)) }

    public func description(_ value: String) -> Self { with("description", .string(value)) }

    public func status(_ id: String) -> Self { with("statusId", .string(id)) }

    public func priority(_ value: Priority) -> Self { with("priority", .number(Double(value.rawValue))) }

    public func assignee(_ id: String?) -> Self { with("assigneeId", id.map(JSONValue.string) ?? .null) }

    public func labels(_ ids: [String]) -> Self { with("labelIds", .array(ids.map(JSONValue.string))) }

    public func project(_ id: String?) -> Self { with("projectId", id.map(JSONValue.string) ?? .null) }

    public func dueDate(_ day: String?) -> Self { with("dueDate", day.map(JSONValue.string) ?? .null) }

    public func cycle(_ id: String?) -> Self { with("cycleId", id.map(JSONValue.string) ?? .null) }

    private func with(_ key: String, _ value: JSONValue) -> Self {
        var copy = self
        copy.fields[key] = value
        return copy
    }
}
