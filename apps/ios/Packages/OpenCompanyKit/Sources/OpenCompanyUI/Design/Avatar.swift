import OpenCompanyKit
import SwiftUI
import UIKit

@MainActor
public final class ImageLoader {
    private let client: APIClient
    private let session: URLSession
    private let memory = NSCache<NSURL, UIImage>()
    private var loading: [URL: Task<UIImage?, Never>] = [:]

    public init(client: APIClient) {
        self.client = client
        let configuration = URLSessionConfiguration.default
        configuration.urlCache = URLCache(memoryCapacity: 16 << 20, diskCapacity: 200 << 20)
        configuration.requestCachePolicy = .returnCacheDataElseLoad
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        session = URLSession(configuration: configuration)
        memory.totalCostLimit = 48 << 20
    }

    public func url(_ path: String) -> URL {
        client.url(path)
    }

    func cached(_ url: URL) -> UIImage? {
        memory.object(forKey: url as NSURL)
    }

    public func image(at url: URL, maxPixel: CGFloat) async -> UIImage? {
        if let image = memory.object(forKey: url as NSURL) { return image }
        if let task = loading[url] { return await task.value }
        let request = client.authorized(URLRequest(url: url))
        let session = session
        let task = Task { await Self.fetch(request, with: session, maxPixel: maxPixel) }
        loading[url] = task
        let image = await task.value
        loading[url] = nil
        if let image {
            memory.setObject(image, forKey: url as NSURL, cost: Int(image.size.width * image.size.height * image.scale * image.scale * 4))
        }
        return image
    }

    public func download(_ attachment: Attachment) async throws -> URL {
        let folder = URL.cachesDirectory.appending(path: "Attachments/\(attachment.id)", directoryHint: .isDirectory)
        let name = attachment.name.replacingOccurrences(of: "/", with: "_")
        let target = folder.appending(path: name.isEmpty ? "file" : name)
        if FileManager.default.fileExists(atPath: target.path(percentEncoded: false)) { return target }
        let request = client.authorized(URLRequest(url: url("files/\(attachment.id)/\(attachment.name)")))
        let (temporary, response) = try await session.download(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: target)
        try FileManager.default.moveItem(at: temporary, to: target)
        return target
    }

    @concurrent
    private nonisolated static func fetch(_ request: URLRequest, with session: URLSession, maxPixel: CGFloat) async -> UIImage? {
        guard let (data, response) = try? await session.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let source = CGImageSourceCreateWithData(data as CFData, nil)
        else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: image)
    }
}

extension EnvironmentValues {
    @Entry public var imageLoader: ImageLoader?
}

struct RemoteImage<Placeholder: View>: View {
    var url: URL?
    var maxPixel: CGFloat
    @ViewBuilder var placeholder: Placeholder
    @Environment(\.imageLoader) private var loader
    @Environment(\.displayScale) private var scale
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image = image ?? url.flatMap({ loader?.cached($0) }) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                placeholder
            }
        }
        .task(id: url) {
            guard let url, let loader else { return }
            image = await loader.image(at: url, maxPixel: maxPixel * scale)
        }
    }
}

public struct Avatar: View {
    public enum Shape: Sendable {
        case circle, square
    }

    var seed: String
    var path: String?
    var shape: Shape
    var size: CGFloat
    var online = false
    @Environment(\.imageLoader) private var loader

    public init(seed: String, path: String?, shape: Shape = .circle, size: CGFloat, online: Bool = false) {
        self.seed = seed
        self.path = path
        self.shape = shape
        self.size = size
        self.online = online
    }

    public var body: some View {
        let clip = shape == .circle ? AnyShape(Circle()) : AnyShape(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
        RemoteImage(url: path.flatMap { loader?.url($0) }, maxPixel: size) {
            Rectangle().fill(Seed.gradient(seed))
        }
        .frame(width: size, height: size)
        .clipShape(clip)
        .mask {
            if online {
                ZStack {
                    Rectangle()
                    Circle()
                        .frame(width: size * 0.42, height: size * 0.42)
                        .position(x: size * 0.85, y: size * 0.85)
                        .blendMode(.destinationOut)
                }
                .compositingGroup()
            } else {
                Rectangle()
            }
        }
        .overlay {
            if online {
                Circle()
                    .fill(Color.ocSuccess)
                    .frame(width: size * 0.3, height: size * 0.3)
                    .position(x: size * 0.85, y: size * 0.85)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

extension Avatar {
    init(member: Member?, userId: String, size: CGFloat, online: Bool = false) {
        self.init(
            seed: userId,
            path: member?.avatarId.map { "avatars/\(userId)/\($0)" },
            shape: member?.kind == .bot ? .square : .circle,
            size: size,
            online: online
        )
    }

    init(workspace: Workspace, size: CGFloat) {
        self.init(
            seed: workspace.id,
            path: workspace.logoId.map { "avatars/workspaces/\(workspace.id)/\($0)" },
            shape: .square,
            size: size
        )
    }

    init(team: Team, size: CGFloat) {
        self.init(seed: team.id, path: nil, shape: .square, size: size)
    }
}

struct AvatarStack: View {
    var userIds: [String]
    var size: CGFloat
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(spacing: -size * 0.3) {
            ForEach(userIds.prefix(3), id: \.self) { id in
                Avatar(member: directory.member(id), userId: id, size: size)
                    .padding(1.5)
                    .background(Color.ocBackground, in: .circle)
            }
        }
    }
}
