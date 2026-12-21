import Foundation
import GRDB
import Observation

@MainActor
@Observable
public final class AccountSession: Identifiable {
    public nonisolated let id: String
    public let account: Account
    public let client: APIClient
    public let store: Store
    public let workspaces: Live<[Workspace]>
    public let me: Live<Me?>
    public private(set) var workspace: WorkspaceSession?
    public private(set) var loaded = false
    public private(set) var options: ServerOptions?
    @ObservationIgnored public var onSignedOut: () -> Void = {}
    private var unread: [String: Int] = [:]

    public init(account: Account, token: String, store: Store? = nil) throws {
        id = account.id
        self.account = account
        client = APIClient(server: account.server, token: token)
        let store = try store ?? Store(at: account.databaseURL)
        self.store = store
        workspaces = Live(store, initial: []) { db in try db.fetch(Workspace.self, in: "") }
        me = Live(store, initial: nil) { db in try db.fetchOne(Me.self, key: "me", in: "") }
        loaded = !workspaces.value.isEmpty
        options = ServerOptions.cached(for: account.id)
    }

    public var uploadLimit: Int { options?.uploadLimit ?? ServerOptions.defaultUploadLimit }

    private var optionsKey: String { ServerOptions.key(for: id) }

    public var badge: Int {
        unread.reduce(0) { total, entry in
            total + (entry.key == workspace?.id ? workspace?.unreadInbox ?? entry.value : entry.value)
        }
    }

    public func unreadCount(for workspaceId: String) -> Int {
        workspaceId == workspace?.id ? workspace?.unreadInbox ?? 0 : unread[workspaceId] ?? 0
    }

    public func start() async {
        if workspace == nil, let first = preferredWorkspace(in: workspaces.value) {
            select(first)
        }
        do {
            try await refresh()
        } catch let error as APIError where error.isUnauthorized {
            onSignedOut()
        } catch {}
    }

    public func refresh() async throws {
        async let list = client.send(API.workspaces)
        async let profile = client.send(API.me)
        async let serverOptions = try? client.send(API.options)
        let (workspaces, me) = try await (list, profile)
        if let fetched = await serverOptions {
            options = fetched
            AppGroup.defaults.set(try? JSONEncoder().encode(fetched), forKey: optionsKey)
        }
        try await store.write { db in
            try db.replace(workspaces, in: "")
            try db.save(me, in: "")
        }
        loaded = true
        if let current = workspace?.id, workspaces.contains(where: { $0.id == current }) {
        } else if let first = preferredWorkspace(in: workspaces) {
            select(first)
        } else {
            workspace?.stop()
            workspace = nil
        }
        await withTaskGroup(of: (String, Int)?.self) { group in
            for workspace in workspaces {
                group.addTask { [client] in
                    guard let count = try? await client.send(API.unreadInbox(workspace.id)) else { return nil }
                    return (workspace.id, count.count)
                }
            }
            for await result in group {
                guard let (id, count) = result else { continue }
                unread[id] = count
                if id == self.workspace?.id { self.workspace?.unreadInbox = count }
            }
        }
    }

    public func select(_ workspaceId: String) {
        guard workspace?.id != workspaceId else { return }
        workspace?.stop()
        let session = WorkspaceSession(id: workspaceId, meId: account.userId, client: client, store: store)
        session.unreadInbox = unread[workspaceId] ?? 0
        session.onEnd = { [weak self] ending in self?.ended(ending) }
        session.handoff = Handoff(accountId: account.id)
        workspace = session
        AppGroup.defaults.set(workspaceId, forKey: "workspace.\(account.id)")
        session.start()
    }

    public func workspace(slug: String) -> Workspace? {
        workspaces.value.first { $0.slug == slug }
    }

    public func accept(invitation token: String) async throws {
        let accepted = try await client.send(API.acceptInvitation(token))
        try await refresh()
        select(accepted.workspaceId)
    }

    public func pause() {
        workspace?.stop()
    }

    public func resume() {
        workspace?.start()
    }

    public func signOut(push: PushRegistration) async {
        workspace?.stop()
        await push.unregister(account, client: client)
        _ = try? await client.send(API.signOut)
    }

    private func ended(_ ending: WorkspaceSession.Ending) {
        switch ending {
        case .signedOut:
            onSignedOut()
        case .removed:
            let removed = workspace?.id
            workspace?.stop()
            workspace = nil
            Task {
                if let removed {
                    _ = try? await store.write { db in try db.remove(Workspace.self, keys: [removed], in: "") }
                }
                try? await refresh()
            }
        }
    }

    private func preferredWorkspace(in workspaces: [Workspace]) -> String? {
        let saved = AppGroup.defaults.string(forKey: "workspace.\(account.id)")
        return workspaces.first { $0.id == saved }?.id ?? workspaces.first?.id
    }
}
