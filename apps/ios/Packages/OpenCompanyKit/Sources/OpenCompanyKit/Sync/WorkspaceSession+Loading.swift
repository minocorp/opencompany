import Foundation
import GRDB

public struct SearchResults: Hashable, Sendable {
    public var messages: [Message] = []
    public var issues: [Issue] = []
    public var documents: [Page] = []

    public init(messages: [Message] = [], issues: [Issue] = [], documents: [Page] = []) {
        self.messages = messages
        self.issues = issues
        self.documents = documents
    }

    public var isEmpty: Bool { messages.isEmpty && issues.isEmpty && documents.isEmpty }
}

extension WorkspaceSession {
    public static let pageSize = 50

    func load(_ reload: Reload) async {
        let scope = id
        do {
            switch reload {
            case .workspace:
                async let workspaces = client.send(API.workspaces)
                async let me = client.send(API.me)
                let (list, profile) = try await (workspaces, me)
                await enqueue { db in
                    try db.replace(list, in: "")
                    try db.save(profile, in: "")
                }.value
            case .channels:
                async let channels = client.send(API.channels(scope))
                async let categories = client.send(API.categories(scope))
                let (list, groups) = try await (channels, categories)
                await enqueue { db in
                    try db.replace(list, in: scope)
                    try db.replace(groups, in: scope)
                }.value
                await shareDirectory()
            case .members:
                let list = try await client.send(API.members(scope))
                await enqueue { db in try db.replace(list, in: scope) }.value
                await shareDirectory()
            case .teams:
                let list = try await client.send(API.teams(scope))
                await enqueue { db in try db.replace(list, in: scope) }.value
            case .labels:
                let list = try await client.send(API.labels(scope))
                await enqueue { db in try db.replace(list, in: scope) }.value
            case .projects:
                let list = try await client.send(API.projects(scope))
                await enqueue { db in try db.replace(list, in: scope) }.value
            case .favorites:
                let list = try await client.send(API.favorites(scope))
                await enqueue { db in try db.replace(list, in: scope) }.value
            case .documents:
                let list = try await client.send(API.documents(scope))
                await enqueue { db in
                    let cached = Dictionary(uniqueKeysWithValues: try db.fetch(Page.self, in: scope).map { ($0.id, $0) })
                    let merged = list.map { document in
                        var document = document
                        if let known = cached[document.id], known.updatedAt == document.updatedAt {
                            document.markdown = known.markdown
                        }
                        return document
                    }
                    try db.replace(merged, in: scope)
                }.value
            case .bots:
                let list = try await client.send(API.bots(scope))
                await enqueue { db in try db.replace(list, in: scope) }.value
            case .calls:
                let available = try await client.send(API.callsAvailable).available
                setCallsAvailable(available)
                guard available else { return }
                let live = try await client.send(API.activeCalls(scope))
                await enqueue { db in
                    let ended = try db.fetch(Call.self, in: scope).filter(\.isLive).filter { call in
                        !live.contains { $0.id == call.id }
                    }
                    try db.remove(Call.self, keys: ended.map(\.id), in: scope)
                    try db.save(live, in: scope)
                }.value
            case .inbox:
                async let count = client.send(API.unreadInbox(scope))
                async let page = client.send(API.inbox(scope, filter: .unread))
                let (unread, items) = try await (count, page)
                unreadInbox = unread.count
                await storeInbox(items, filter: .unread, before: nil)
            }
        } catch {}
    }

    func shareDirectory() async {
        guard let handoff else { return }
        let scope = id
        let snapshot = try? await store.read { db -> SharedWorkspace? in
            guard let workspace = try db.fetchOne(Workspace.self, key: scope, in: "") else { return nil }
            let people = try db.fetch(Member.self, in: scope).filter { $0.kind == .human }.map {
                SharedWorkspace.Person(id: $0.userId, name: $0.name, avatarId: $0.avatarId)
            }
            let conversations = try db.fetch(Channel.self, in: scope)
                .filter { $0.isConversation && $0.joined && !$0.hidden && !$0.isArchived }
                .sorted { ($0.lastMessageId ?? "") > ($1.lastMessageId ?? "") }
                .map {
                    SharedWorkspace.Conversation(
                        id: $0.id,
                        kind: $0.kind,
                        name: $0.name,
                        participantIds: $0.participantIds,
                        lastMessageId: $0.lastMessageId
                    )
                }
            return SharedWorkspace(id: workspace.id, name: workspace.name, people: people, conversations: conversations)
        }
        if let snapshot { handoff.save(snapshot) }
    }

    func refreshChannel(_ channelId: String) async {
        let scope = id
        do {
            let channel = try await client.send(API.channel(channelId))
            await enqueue { db in try db.save(channel, in: scope) }.value
        } catch let error as APIError where error.isGone {
            await enqueue { db in try db.remove(Channel.self, keys: [channelId], in: scope) }.value
        } catch {}
    }

    public func refreshIssue(_ issueId: String) async {
        let scope = id
        do {
            async let issue = client.send(API.issue(issueId))
            async let activity = client.send(API.activity(issueId))
            let (fresh, changes) = try await (issue, activity)
            await enqueue { db in
                try db.save(fresh, in: scope)
                try db.replace(changes, in: scope) { $0.issueId == issueId }
            }.value
        } catch let error as APIError where error.isGone {
            await enqueue { db in try db.remove(Issue.self, keys: [issueId], in: scope) }.value
        } catch {}
    }

    @discardableResult
    public func loadMessages(in channelId: String, before oldest: Message? = nil) async throws -> Bool {
        let scope = id
        let page = try await client.send(API.messages(channelId, before: oldest?.id, limit: Self.pageSize))
        let complete = page.count < Self.pageSize
        await enqueue { db in
            let keys = Set(page.map(\.id))
            let floor = complete ? "" : page.last?.sort ?? ""
            let ceiling = oldest?.sort
            let stale = try db.fetch(Message.self, in: scope, .parent(channelId)).filter { message in
                guard !keys.contains(message.id), message.sort >= floor else { return false }
                if let ceiling { return message.sort < ceiling }
                return true
            }
            try db.remove(Message.self, keys: stale.map(\.id), in: scope)
            if oldest == nil, !complete, let last = page.last {
                try db.remove(Message.self, in: scope, .parent(channelId), .before(last.sort))
            }
            try db.save(page, in: scope)
        }.value
        return !complete
    }

    public func loadThread(_ rootId: String) async throws {
        let scope = id
        let root = try await client.send(API.message(rootId))
        var replies: [Message] = []
        while true {
            let page = try await client.send(API.replies(rootId, after: replies.last?.id, limit: 100))
            replies += page
            if page.count < 100 { break }
        }
        let all = replies
        await enqueue { db in
            try db.save(root, in: scope)
            try db.replace(all, in: scope) { $0.threadId == rootId }
        }.value
    }

    public func loadInbox(_ filter: InboxFilter, before: InboxItem? = nil) async throws -> Bool {
        let items = try await client.send(API.inbox(id, filter: filter, before: before?.id))
        if before == nil, filter == .unread {
            unreadInbox = max(unreadInbox, items.count)
        }
        await storeInbox(items, filter: filter, before: before)
        return items.count == Self.pageSize
    }

    private func storeInbox(_ items: [InboxItem], filter: InboxFilter, before: InboxItem?) async {
        let scope = id
        let complete = items.count < Self.pageSize
        await enqueue { db in
            let keys = Set(items.map(\.id))
            let floor = complete ? "" : items.last?.sort ?? ""
            let ceiling = before?.sort
            let now = Date.now
            for cached in try db.fetch(InboxItem.self, in: scope) where !keys.contains(cached.id) {
                guard cached.sort >= floor, ceiling.map({ cached.sort < $0 }) ?? true else { continue }
                if filter == .unread {
                    if cached.isUnread {
                        var read = cached
                        read.readAt = now
                        try db.save(read, in: scope)
                    }
                } else {
                    try db.remove(InboxItem.self, keys: [cached.id], in: scope)
                }
            }
            try db.save(items, in: scope)
        }.value
    }

    public func loadIssues(_ query: IssueQuery) async throws {
        let scope = id
        let issues = try await client.send(API.issues(scope, query))
        let complete = issues.count < query.limit
        await enqueue { db in
            guard complete else { return try db.save(issues, in: scope) }
            let categories = Dictionary(
                try db.fetch(Team.self, in: scope).flatMap { team in team.statuses.map { ($0.id, $0.category) } },
                uniquingKeysWith: { first, _ in first }
            )
            try db.replace(issues, in: scope) { issue in
                query.matches(issue, category: categories[issue.statusId])
            }
        }.value
    }

    public func issue(identifier: String) async throws -> Issue {
        let scope = id
        let issue = try await client.send(API.issue(scope, identifier: identifier))
        await enqueue { db in try db.save(issue, in: scope) }.value
        return issue
    }

    public func loadDocument(_ documentId: String) async throws {
        let scope = id
        let document = try await client.send(API.document(documentId))
        await enqueue { db in try db.save(document, in: scope) }.value
    }

    public func loadMessage(_ messageId: String) async throws -> Message {
        let scope = id
        let message = try await client.send(API.message(messageId))
        await enqueue { db in try db.save(message, in: scope) }.value
        return message
    }

    public func search(_ text: String) async throws -> SearchResults {
        let query = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return SearchResults() }
        async let messages = client.send(API.searchMessages(id, text: query))
        async let issues = client.send(API.issues(id, IssueQuery(text: query)))
        async let documents = client.send(API.searchDocuments(id, text: query))
        return try await SearchResults(messages: messages, issues: Array(issues.prefix(20)), documents: documents)
    }
}

extension IssueQuery {
    func matches(_ issue: Issue, category: StatusCategory?) -> Bool {
        if let teamId, issue.teamId != teamId { return false }
        if let assigneeId, issue.assigneeId != assigneeId { return false }
        if let creatorId, issue.creatorId != creatorId { return false }
        if let projectId, issue.projectId != projectId { return false }
        if let cycleId, issue.cycleId != cycleId { return false }
        if !categories.isEmpty, !categories.contains(category ?? .unknown) { return false }
        return text == nil
    }
}
