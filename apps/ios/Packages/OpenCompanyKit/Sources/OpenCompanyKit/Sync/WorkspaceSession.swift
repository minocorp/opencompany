import Foundation
import GRDB
import Observation

@MainActor
@Observable
public final class WorkspaceSession: Identifiable {
    public enum Connection: Sendable {
        case connecting, live, offline
    }

    public enum Ending: Sendable {
        case signedOut, removed
    }

    public struct TypingEntry: Hashable, Sendable {
        public var userId: String
        public var status: String?
        var until: Date
    }

    public enum CallSignal: Sendable {
        case changed(Call)
        case declined(callId: String, userId: String)
        case knocked(requestId: String)
    }

    enum Reload: CaseIterable, Sendable {
        case workspace, channels, members, teams, labels, projects, favorites, documents, inbox, bots, calls
    }

    public nonisolated let id: String
    public let meId: String
    public let client: APIClient
    public let store: Store
    public private(set) var connection = Connection.connecting
    public private(set) var online: Set<String> = []
    public private(set) var typists: [String: [TypingEntry]] = [:]
    public internal(set) var unreadInbox = 0
    public private(set) var callsAvailable: Bool
    public private(set) var generation = 0
    @ObservationIgnored public var onEnd: (Ending) -> Void = { _ in }
    @ObservationIgnored public var onCall: (CallSignal) -> Void = { _ in }
    @ObservationIgnored public var handoff: Handoff?

    @ObservationIgnored private var cursor: Int?
    @ObservationIgnored private var streamTask: Task<Void, Never>?
    @ObservationIgnored private var stoppedAt: Date?
    @ObservationIgnored private var pendingReloads: Set<Reload> = []
    @ObservationIgnored private var reloadTask: Task<Void, Never>?
    @ObservationIgnored private var typingExpiry: Task<Void, Never>?
    @ObservationIgnored private var lastWrite: Task<Void, Never>?
    @ObservationIgnored var lastTypingSent: [String: Date] = [:]
    @ObservationIgnored var delivering: Set<String> = []
    @ObservationIgnored var pendingReads: [String: Task<Void, Never>] = [:]
    @ObservationIgnored var tools: [String: (loadedAt: Date, tools: [AvailableTool])] = [:]
    @ObservationIgnored var resources: [String: AppResource] = [:]

    public init(id: String, meId: String, client: APIClient, store: Store) {
        self.id = id
        self.meId = meId
        self.client = client
        self.store = store
        callsAvailable = UserDefaults.standard.bool(forKey: Self.callsKey(id))
    }

    func setCallsAvailable(_ available: Bool) {
        callsAvailable = available
        UserDefaults.standard.set(available, forKey: Self.callsKey(id))
    }

    private static func callsKey(_ id: String) -> String {
        "calls.\(id)"
    }

    public func start() {
        guard streamTask == nil else { return }
        if let stoppedAt, Date.now.timeIntervalSince(stoppedAt) > 600 { cursor = nil }
        connection = .connecting
        streamTask = Task { [weak self] in await self?.follow() }
    }

    public func stop() {
        streamTask?.cancel()
        streamTask = nil
        stoppedAt = .now
        online = []
        typists = [:]
    }

    public func refresh() async {
        await withTaskGroup(of: Void.self) { group in
            for reload in Reload.allCases {
                group.addTask { await self.load(reload) }
            }
        }
        generation += 1
    }

    public func typing(in channelId: String, thread threadId: String?) -> [TypingEntry] {
        typists[Self.place(channelId, threadId)]?.filter { $0.userId != meId } ?? []
    }

    private func follow() async {
        var attempt = 0
        while !Task.isCancelled {
            do {
                var fresh = true
                let resync = cursor == nil
                for try await item in client.stream(API.events(id, after: cursor)) {
                    if fresh {
                        fresh = false
                        attempt = 0
                        connection = .live
                        Task {
                            if resync { await refresh() }
                            if let handoff { await adopt(handoff.takeDrafts(in: id)) }
                            flushOutbox()
                        }
                    }
                    apply(item)
                }
            } catch {
                if Task.isCancelled || error.isCancellation { return }
                if let error = error as? APIError {
                    if error.isUnauthorized { return onEnd(.signedOut) }
                    if error.isGone { return onEnd(.removed) }
                }
            }
            guard !Task.isCancelled else { return }
            connection = .offline
            let delay = min(30, 0.5 * pow(2, Double(min(attempt, 6)))) * Double.random(in: 0.8...1.2)
            attempt += 1
            try? await Task.sleep(for: .seconds(delay))
        }
    }

    private func apply(_ item: StreamItem) {
        switch item {
        case .event(let event):
            cursor = event.seq
            apply(event)
        case .signal(.presence(let online)):
            self.online = online
        case .signal(.typing(let typist)):
            note(typist)
        case .signal(.stream(let text)):
            let scope = id
            enqueue { db in
                try db.update(Message.self, key: text.messageId, in: scope) {
                    $0.body = text.body
                    $0.streaming = text.streaming
                }
            }
        case .ignored:
            break
        }
    }

    private func apply(_ event: WorkspaceEvent) {
        let scope = id
        switch event.change {
        case .message(let message):
            enqueue { db in try db.save(message, in: scope) }
            if event.type == "message.created", let author = message.authorId {
                clearTyping(author, at: Self.place(message.channelId, message.threadId))
            }
            schedule(.channels)
        case .channel(let channelId):
            Task { await refreshChannel(channelId) }
        case .channels:
            schedule(.channels)
        case .members:
            schedule(.members)
        case .memberRemoved(let userId):
            if userId == meId { onEnd(.removed) } else { schedule(.members) }
        case .issue(let issueId):
            Task { await refreshIssue(issueId) }
        case .issueDeleted(let issueId):
            enqueue { db in
                try db.remove(Issue.self, keys: [issueId], in: scope)
                try db.remove(IssueActivity.self, in: scope, .parent(issueId))
            }
        case .projects:
            schedule(.projects)
        case .teams:
            schedule(.teams)
        case .cycles(let teamId):
            Task { try? await loadCycles(teamId) }
        case .labels:
            schedule(.labels)
        case .favorites:
            schedule(.favorites)
        case .inbox:
            schedule(.inbox)
        case .documents:
            schedule(.documents)
        case .workspace:
            schedule(.workspace)
        case .bots:
            schedule(.bots)
        case .ephemeral(_, let channelId):
            Task { try? await loadEphemerals(in: channelId) }
        case .ephemeralDeleted(let ephemeralId, _):
            enqueue { db in try db.remove(Ephemeral.self, keys: [ephemeralId], in: scope) }
        case .call(let callId):
            Task { await refreshCall(callId) }
        case .callDeclined(let callId, let userId):
            onCall(.declined(callId: callId, userId: userId))
        case .callKnocked(let requestId):
            onCall(.knocked(requestId: requestId))
        case .other:
            break
        }
    }

    @discardableResult
    func enqueue(_ updates: @escaping @Sendable (Database) throws -> Void) -> Task<Void, Never> {
        let previous = lastWrite
        let store = store
        let task = Task {
            await previous?.value
            _ = try? await store.write(updates)
        }
        lastWrite = task
        return task
    }

    func schedule(_ reload: Reload) {
        pendingReloads.insert(reload)
        guard reloadTask == nil else { return }
        reloadTask = Task {
            try? await Task.sleep(for: .milliseconds(350))
            let batch = pendingReloads
            pendingReloads = []
            reloadTask = nil
            await withTaskGroup(of: Void.self) { group in
                for reload in batch {
                    group.addTask { await self.load(reload) }
                }
            }
        }
    }

    private func note(_ typist: Typist) {
        let place = Self.place(typist.channelId, typist.threadId)
        var entries = typists[place, default: []].filter { $0.userId != typist.userId }
        entries.append(TypingEntry(userId: typist.userId, status: typist.status, until: .now.addingTimeInterval(6)))
        typists[place] = entries
        expireTyping()
    }

    private func clearTyping(_ userId: String, at place: String) {
        guard let entries = typists[place], entries.contains(where: { $0.userId == userId }) else { return }
        typists[place] = entries.filter { $0.userId != userId }
    }

    private func expireTyping() {
        typingExpiry?.cancel()
        guard let soonest = typists.values.joined().map(\.until).min() else { return }
        typingExpiry = Task {
            try? await Task.sleep(for: .seconds(max(0.05, soonest.timeIntervalSinceNow)))
            guard !Task.isCancelled else { return }
            let now = Date.now
            typists = typists.compactMapValues { entries in
                let alive = entries.filter { $0.until > now }
                return alive.isEmpty ? nil : alive
            }
            expireTyping()
        }
    }

    static func place(_ channelId: String, _ threadId: String?) -> String {
        "\(channelId):\(threadId ?? "")"
    }
}
