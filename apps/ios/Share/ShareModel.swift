import AVFoundation
import ImageIO
import Intents
import OpenCompanyKit
import UIKit
import UniformTypeIdentifiers

@MainActor
@Observable
final class ShareModel {
    struct Destination: Identifiable, Hashable {
        let workspace: SharedWorkspace
        let conversation: SharedWorkspace.Conversation

        var id: String { "\(workspace.id):\(conversation.id)" }
    }

    struct Item: Identifiable {
        let id = UUID()
        let name: String
        let thumbnail: UIImage?
        let source: Source
    }

    enum Source: Sendable {
        case image(Data, name: String, type: UTType?)
        case video(URL, name: String)
        case file(URL)
    }

    enum Phase: Equatable {
        case loading, ready, sending, queued
    }

    nonisolated static let uploads = Uploads(identifier: Uploads.shareIdentifier)
    static let maximum = 10

    let accounts = AccountStore.shared.accounts()
    var accountId: String? {
        didSet {
            guard accountId != oldValue else { return }
            selection = nil
            loadWorkspaces()
        }
    }
    var selection: Destination?
    var query = ""
    var text = ""
    private(set) var workspaces: [SharedWorkspace] = []
    private(set) var items: [Item] = []
    private(set) var phase = Phase.loading
    private(set) var notice: String?
    @ObservationIgnored private weak var context: NSExtensionContext?

    init(context: NSExtensionContext?) {
        self.context = context
        let suggested = (context?.intent as? INSendMessageIntent)?.conversationIdentifier?.split(separator: ":").map(String.init)
        accountId = accounts.first { $0.id == suggested?.first }?.id
            ?? accounts.first { $0.id == UserDefaults.standard.string(forKey: "account") }?.id
            ?? accounts.first?.id
        loadWorkspaces()
        if let suggested, suggested.count == 2 {
            selection = destinations.first { $0.conversation.id == suggested[1] }
        }
        Task { await loadItems() }
    }

    var account: Account? { accounts.first { $0.id == accountId } }

    var destinations: [Destination] {
        workspaces.flatMap { workspace in
            workspace.conversations.map { Destination(workspace: workspace, conversation: $0) }
        }
    }

    func destinations(in workspace: SharedWorkspace) -> [Destination] {
        let needle = query.trimmingCharacters(in: .whitespaces)
        return workspace.conversations
            .map { Destination(workspace: workspace, conversation: $0) }
            .filter { needle.isEmpty || title(of: $0).localizedStandardContains(needle) }
    }

    func title(of destination: Destination) -> String {
        destination.workspace.title(of: destination.conversation, me: account?.userId ?? "")
    }

    func avatar(of destination: Destination) -> UIImage? {
        guard destination.conversation.kind == .direct, let me = account?.userId else { return nil }
        let others = destination.conversation.participantIds.filter { $0 != me }
        guard others.count == 1, let person = destination.workspace.person(others[0]), let avatarId = person.avatarId else { return nil }
        let cache = AppGroup.container.appending(path: "Avatars/\(person.id)-\(avatarId)")
        return (try? Data(contentsOf: cache)).flatMap(UIImage.init(data:))
    }

    var canSend: Bool {
        guard selection != nil, phase == .ready else { return false }
        return !items.isEmpty || !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    func remove(_ item: Item) {
        items.removeAll { $0.id == item.id }
    }

    func cancel() {
        context?.cancelRequest(withError: CocoaError(.userCancelled))
    }

    func done() {
        context?.completeRequest(returningItems: nil)
    }

    func send() {
        guard canSend, let account, let selection else { return }
        phase = .sending
        notice = nil
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let workspaceId = selection.workspace.id
        let channelId = selection.conversation.id
        let sources = items.map(\.source)
        let limit = ServerOptions.cached(for: account.id)?.uploadLimit ?? ServerOptions.defaultUploadLimit
        Task {
            if sources.isEmpty {
                let draft = Draft(channelId: channelId, threadId: nil, alsoInChannel: false, body: body)
                await donate(selection, account: account)
                do {
                    guard let token = AccountStore.shared.token(for: account) else { throw PreparationError.signedOut }
                    _ = try await APIClient(server: account.server, token: token).send(API.send(draft))
                    done()
                } catch {
                    Handoff(accountId: account.id).post(draft, in: workspaceId)
                    phase = .queued
                }
                return
            }
            var staged: [DraftAttachment] = []
            for source in sources {
                do {
                    let job = try await Self.stage(source, limit: limit, account: account, workspaceId: workspaceId)
                    staged.append(DraftAttachment(id: job.id, name: job.name, contentType: job.contentType, size: job.size, width: job.width, height: job.height))
                } catch {
                    await Self.uploads.cancel(staged.map(\.id))
                    notice = Self.describe(error)
                    phase = .ready
                    return
                }
            }
            Handoff(accountId: account.id).post(
                Draft(channelId: channelId, threadId: nil, alsoInChannel: false, body: body, attachments: staged),
                in: workspaceId
            )
            await donate(selection, account: account)
            done()
        }
    }

    private func loadWorkspaces() {
        workspaces = accountId.map { Handoff(accountId: $0).workspaces() } ?? []
    }

    private func loadItems() async {
        let providers = (context?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        var lines: [String] = []
        for provider in providers {
            switch await Self.load(provider) {
            case .text(let line):
                if !lines.contains(line) { lines.append(line) }
            case .item(let source):
                guard items.count < Self.maximum else {
                    notice = String(localized: "Only the first \(Self.maximum) items are shared")
                    continue
                }
                items.append(Item(name: Self.name(of: source), thumbnail: await Self.thumbnail(for: source), source: source))
            case nil:
                continue
            }
        }
        text = lines.joined(separator: "\n")
        phase = .ready
    }

    private func donate(_ destination: Destination, account: Account) async {
        let me = account.userId
        let people = destination.conversation.kind == .direct
            ? destination.conversation.participantIds.filter { $0 != me }.compactMap { destination.workspace.person($0) }.map {
                INPerson(
                    personHandle: INPersonHandle(value: $0.id, type: .unknown),
                    nameComponents: nil,
                    displayName: $0.name,
                    image: nil,
                    contactIdentifier: nil,
                    customIdentifier: $0.id
                )
            }
            : nil
        let intent = INSendMessageIntent(
            recipients: people,
            outgoingMessageType: .outgoingMessageText,
            content: nil,
            speakableGroupName: INSpeakableString(spokenPhrase: title(of: destination)),
            conversationIdentifier: "\(account.id):\(destination.conversation.id)",
            serviceName: nil,
            sender: nil,
            attachments: nil
        )
        if let image = avatar(of: destination)?.pngData() {
            intent.setImage(INImage(imageData: image), forParameterNamed: \.speakableGroupName)
        }
        let interaction = INInteraction(intent: intent, response: nil)
        interaction.direction = .outgoing
        try? await interaction.donate()
    }

    private static func describe(_ error: any Error) -> String {
        switch error as? PreparationError {
        case .tooLarge(let limit): String(localized: "Files must be smaller than \(Int64(limit).formatted(.byteCount(style: .file)))")
        case .unreadable: String(localized: "Something couldn’t be read")
        case .signedOut: String(localized: "Sign in to opencompany again")
        case nil: error.localizedDescription
        }
    }

    private static func name(of source: Source) -> String {
        switch source {
        case .image(_, let name, _), .video(_, let name): name
        case .file(let url): url.lastPathComponent
        }
    }

    @concurrent
    private nonisolated static func stage(_ source: Source, limit: Int, account: Account, workspaceId: String) async throws -> UploadJob {
        let prepared: PreparedFile
        switch source {
        case .image(let data, let name, let type):
            prepared = try MediaPreparation.image(data, name: name, type: type, limit: limit)
        case .video(let url, let name):
            prepared = try await MediaPreparation.video(at: url, name: name, limit: limit)
        case .file(let url):
            prepared = try MediaPreparation.file(at: url, limit: limit)
        }
        return try uploads.stage(prepared, account: account, workspaceId: workspaceId)
    }

    @concurrent
    private nonisolated static func thumbnail(for source: Source) async -> UIImage? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 240,
        ]
        switch source {
        case .image(let data, _, _):
            guard let image = CGImageSourceCreateWithData(data as CFData, nil),
                  let thumbnail = CGImageSourceCreateThumbnailAtIndex(image, 0, options as CFDictionary)
            else { return nil }
            return UIImage(cgImage: thumbnail)
        case .video(let url, _):
            let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
            generator.appliesPreferredTrackTransform = true
            generator.maximumSize = CGSize(width: 240, height: 240)
            guard let frame = try? await generator.image(at: .zero).image else { return nil }
            return UIImage(cgImage: frame)
        case .file(let url):
            guard let image = CGImageSourceCreateWithURL(url as CFURL, nil),
                  let thumbnail = CGImageSourceCreateThumbnailAtIndex(image, 0, options as CFDictionary)
            else { return nil }
            return UIImage(cgImage: thumbnail)
        }
    }
}

private enum Loaded: Sendable {
    case text(String)
    case item(ShareModel.Source)
}

extension ShareModel {
    fileprivate static func load(_ provider: NSItemProvider) async -> Loaded? {
        let name = provider.suggestedName
        if provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier), let url = await file(provider, type: .movie) {
            return .item(.video(url, name: name ?? url.deletingPathExtension().lastPathComponent))
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier), let data = await data(provider, type: .image) {
            let type = provider.registeredContentTypes.first { $0.conforms(to: .image) }
            return .item(.image(data, name: name ?? String(localized: "Photo"), type: type))
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier), let url = await object(provider, as: URL.self) {
            if !url.isFileURL { return .text(url.absoluteString) }
            if let copy = await file(provider, type: .item) { return .item(.file(copy)) }
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier), let text = await object(provider, as: String.self) {
            return .text(text)
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.data.identifier), let url = await file(provider, type: .data) {
            return .item(.file(url))
        }
        return nil
    }

    private static func file(_ provider: NSItemProvider, type: UTType) async -> URL? {
        await withCheckedContinuation { continuation in
            _ = provider.loadFileRepresentation(for: type, openInPlace: false) { url, _, _ in
                guard let url else {
                    continuation.resume(returning: nil)
                    return
                }
                let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
                let copy = folder.appending(path: url.lastPathComponent)
                do {
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                    try FileManager.default.copyItem(at: url, to: copy)
                    continuation.resume(returning: copy)
                } catch {
                    continuation.resume(returning: nil)
                }
            }
        }
    }

    private static func data(_ provider: NSItemProvider, type: UTType) async -> Data? {
        await withCheckedContinuation { continuation in
            _ = provider.loadDataRepresentation(for: type) { data, _ in
                continuation.resume(returning: data)
            }
        }
    }

    private static func object<Value: _ObjectiveCBridgeable & Sendable>(_ provider: NSItemProvider, as type: Value.Type) async -> Value?
    where Value._ObjectiveCType: NSItemProviderReading {
        await withCheckedContinuation { continuation in
            _ = provider.loadObject(ofClass: type) { value, _ in
                continuation.resume(returning: value)
            }
        }
    }
}
