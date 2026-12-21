import AVFoundation
import ImageIO
import OpenCompanyKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers

@MainActor
@Observable
final class AttachmentTray {
    static let maximum = 10

    enum Kind: Hashable, Sendable {
        case image, video, file
    }

    enum Source: Sendable {
        case image(Data, name: String, type: UTType?)
        case video(URL, name: String)
        case file(URL)

        var name: String {
            switch self {
            case .image(_, let name, _), .video(_, let name): name
            case .file(let url): url.lastPathComponent
            }
        }

        var kind: Kind {
            switch self {
            case .image: .image
            case .video: .video
            case .file(let url): UTType(filenameExtension: url.pathExtension)?.conforms(to: .image) == true ? .image : .file
            }
        }

        static func picked(_ url: URL) -> Source {
            let type = UTType(filenameExtension: url.pathExtension)
            if type?.conforms(to: .movie) == true { return .video(url, name: url.lastPathComponent) }
            return .file(url)
        }
    }

    struct Item: Identifiable, Hashable {
        let id: UUID
        var name: String
        var kind: Kind
        var thumbnail: UIImage?
        var jobId: String?
    }

    private(set) var items: [Item] = []
    var notice: String?

    var isEmpty: Bool { items.isEmpty }
    var isPreparing: Bool { items.contains { $0.jobId == nil } }
    var remaining: Int { max(0, Self.maximum - items.count) }

    func add(_ sources: [Source], account: AccountSession, workspaceId: String) {
        let accepted = Array(sources.prefix(remaining))
        notice = sources.count > accepted.count ? String(localized: "You can attach up to \(Self.maximum) files at once") : nil
        let limit = account.uploadLimit
        let owner = account.account
        for source in accepted {
            let item = Item(id: UUID(), name: source.name, kind: source.kind)
            items.append(item)
            Task {
                let thumbnail = await Self.thumbnail(for: source)
                update(item.id) { $0.thumbnail = thumbnail }
                do {
                    let job = try await Self.stage(source, limit: limit, account: owner, workspaceId: workspaceId)
                    if items.contains(where: { $0.id == item.id }) {
                        update(item.id) { $0.jobId = job.id }
                    } else {
                        await Uploads.app.cancel([job.id])
                    }
                } catch {
                    items.removeAll { $0.id == item.id }
                    notice = Self.describe(error, name: source.name, limit: limit)
                }
            }
        }
    }

    func remove(_ item: Item) {
        items.removeAll { $0.id == item.id }
        if let jobId = item.jobId { Task { await Uploads.app.cancel([jobId]) } }
    }

    func take() -> [DraftAttachment] {
        let attachments = items.compactMap { item in item.jobId.flatMap { UploadMonitor.shared.job($0)?.attachment } }
        items = []
        notice = nil
        return attachments
    }

    func clear() {
        let ids = items.compactMap(\.jobId)
        items = []
        notice = nil
        if !ids.isEmpty { Task { await Uploads.app.cancel(ids) } }
    }

    private func update(_ id: UUID, _ change: (inout Item) -> Void) {
        guard let index = items.firstIndex(where: { $0.id == id }) else { return }
        change(&items[index])
    }

    private static func describe(_ error: any Error, name: String, limit: Int) -> String {
        switch error as? PreparationError {
        case .tooLarge(let limit):
            String(localized: "\(name) is larger than \(Int64(limit).formatted(.byteCount(style: .file)))")
        case .unreadable:
            String(localized: "\(name) couldn’t be read")
        case .signedOut:
            String(localized: "Sign in again to attach files")
        case nil:
            error.localizedDescription
        }
    }

    @concurrent
    private nonisolated static func stage(_ source: Source, limit: Int, account: Account, workspaceId: String) async throws -> UploadJob {
        let prepared: PreparedFile
        switch source {
        case .image(let data, let name, let type):
            prepared = try MediaPreparation.image(data, name: name, type: type, limit: limit)
        case .video(let url, let name):
            defer { try? FileManager.default.removeItem(at: url) }
            prepared = try await MediaPreparation.video(at: url, name: name, limit: limit)
        case .file(let url):
            defer { try? FileManager.default.removeItem(at: url) }
            prepared = try MediaPreparation.file(at: url, limit: limit)
        }
        return try Uploads.app.stage(prepared, account: account, workspaceId: workspaceId)
    }

    @concurrent
    private nonisolated static func thumbnail(for source: Source) async -> UIImage? {
        switch source {
        case .image(let data, _, _):
            return CGImageSourceCreateWithData(data as CFData, nil).flatMap(downsample)
        case .file(let url):
            guard source.kind == .image else { return nil }
            return CGImageSourceCreateWithURL(url as CFURL, nil).flatMap(downsample)
        case .video(let url, _):
            return await frame(of: url)
        }
    }

    nonisolated static func frame(of url: URL, type: String? = nil) async -> UIImage? {
        let options = type.map { [AVURLAssetOverrideMIMETypeKey: $0] }
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url, options: options))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 360, height: 360)
        guard let (image, _) = try? await generator.image(at: .zero) else { return nil }
        return UIImage(cgImage: image)
    }

    nonisolated static func downsample(_ source: CGImageSource) -> UIImage? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 240,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary).map { UIImage(cgImage: $0) }
    }
}

enum PickedFiles {
    static func copy(_ url: URL, scoped: Bool) throws -> URL {
        let accessing = scoped && url.startAccessingSecurityScopedResource()
        defer { if accessing { url.stopAccessingSecurityScopedResource() } }
        let folder = FileManager.default.temporaryDirectory.appending(path: "Picked/\(UUID().uuidString)", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let copy = folder.appending(path: url.lastPathComponent)
        try FileManager.default.copyItem(at: url, to: copy)
        return copy
    }
}

struct PickedMovie: Transferable {
    var url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { received in
            PickedMovie(url: try PickedFiles.copy(received.file, scoped: false))
        }
    }
}

struct DroppedFile: Transferable {
    var url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { DroppedFile(url: try PickedFiles.copy($0.file, scoped: false)) }
        FileRepresentation(importedContentType: .image) { DroppedFile(url: try PickedFiles.copy($0.file, scoped: false)) }
        FileRepresentation(importedContentType: .data) { DroppedFile(url: try PickedFiles.copy($0.file, scoped: false)) }
    }
}
