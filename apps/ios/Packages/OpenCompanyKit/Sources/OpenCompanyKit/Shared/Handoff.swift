import Foundation

public struct SharedWorkspace: Codable, Hashable, Sendable, Identifiable {
    public struct Person: Codable, Hashable, Sendable, Identifiable {
        public var id: String
        public var name: String
        public var avatarId: String?
    }

    public struct Conversation: Codable, Hashable, Sendable, Identifiable {
        public var id: String
        public var kind: ChannelKind
        public var name: String?
        public var participantIds: [String]
        public var lastMessageId: String?
    }

    public var id: String
    public var name: String
    public var people: [Person]
    public var conversations: [Conversation]

    public func person(_ id: String?) -> Person? {
        people.first { $0.id == id }
    }

    public func title(of conversation: Conversation, me: String) -> String {
        if conversation.kind != .direct { return "#\(conversation.name ?? "")" }
        let others = conversation.participantIds.filter { $0 != me }.compactMap { person($0)?.name }
        return others.isEmpty ? person(me)?.name ?? "" : others.formatted(.list(type: .and))
    }
}

public struct SharedDraft: Codable, Hashable, Sendable {
    public var workspaceId: String
    public var draft: Draft
}

public struct Handoff: Sendable {
    public let accountId: String

    public init(accountId: String) {
        self.accountId = accountId
    }

    private var folder: URL {
        AppGroup.container.appending(path: "Shared/\(accountId)", directoryHint: .isDirectory)
    }

    private var outbox: URL {
        AppGroup.container.appending(path: "Outbox/\(accountId)", directoryHint: .isDirectory)
    }

    public func save(_ workspace: SharedWorkspace) {
        write(workspace, to: folder.appending(path: "\(workspace.id).json"))
    }

    public func workspaces() -> [SharedWorkspace] {
        read(in: folder).sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    public func workspace(_ id: String) -> SharedWorkspace? {
        read(folder.appending(path: "\(id).json"))
    }

    public func post(_ draft: Draft, in workspaceId: String) {
        write(SharedDraft(workspaceId: workspaceId, draft: draft), to: outbox.appending(path: "\(draft.id).json"))
    }

    public func takeDrafts(in workspaceId: String) -> [SharedDraft] {
        let drafts = (read(in: outbox) as [SharedDraft]).filter { $0.workspaceId == workspaceId }
        for draft in drafts {
            try? FileManager.default.removeItem(at: outbox.appending(path: "\(draft.draft.id).json"))
        }
        return drafts
    }

    public func forget() {
        try? FileManager.default.removeItem(at: folder)
        try? FileManager.default.removeItem(at: outbox)
    }

    private func write(_ value: some Encodable, to url: URL) {
        guard let data = try? JSONEncoder.api.encode(value) else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    private func read<Value: Decodable>(_ url: URL) -> Value? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder.api.decode(Value.self, from: data)
    }

    private func read<Value: Decodable>(in folder: URL) -> [Value] {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        return files.filter { $0.pathExtension == "json" }.compactMap { read($0) }
    }
}
