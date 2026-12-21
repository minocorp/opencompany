import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

public struct PreparedFile: Hashable, Sendable {
    public var url: URL
    public var name: String
    public var contentType: String
    public var size: Int
    public var width: Int?
    public var height: Int?
}

public enum PreparationError: Error, Hashable, Sendable {
    case unreadable
    case tooLarge(limit: Int)
    case signedOut
}

public enum MediaPreparation {
    public static let longestSide = 4096

    public static func image(_ data: Data, name: String, type: UTType?, limit: Int?) throws -> PreparedFile {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { throw PreparationError.unreadable }
        let sourceType = type ?? (CGImageSourceGetType(source) as String?).flatMap(UTType.init)
        if let sourceType, sourceType.conforms(to: .gif) || sourceType.conforms(to: .png) {
            let size = pixelSize(source)
            return try keep(data, name: name, type: sourceType, width: size?.width, height: size?.height, limit: limit)
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: longestSide,
            kCGImageSourceShouldCacheImmediately: true,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            throw PreparationError.unreadable
        }
        let output = scratch(UTType.jpeg.preferredFilenameExtension ?? "jpg")
        guard let destination = CGImageDestinationCreateWithURL(output as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
            throw PreparationError.unreadable
        }
        CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else { throw PreparationError.unreadable }
        return try finish(
            output,
            name: rename(name, to: "jpg"),
            contentType: "image/jpeg",
            width: image.width,
            height: image.height,
            limit: limit
        )
    }

    public static func file(at url: URL, limit: Int?) throws -> PreparedFile {
        let type = UTType(filenameExtension: url.pathExtension)
        if let type, type.conforms(to: .heic) || type.conforms(to: .heif) || type.conforms(to: .rawImage) {
            return try image(Data(contentsOf: url), name: url.lastPathComponent, type: type, limit: limit)
        }
        let output = scratch(url.pathExtension)
        try FileManager.default.copyItem(at: url, to: output)
        var width: Int?
        var height: Int?
        if type?.conforms(to: .image) == true, let source = CGImageSourceCreateWithURL(output as CFURL, nil),
            let size = pixelSize(source)
        {
            width = size.width
            height = size.height
        }
        return try finish(
            output,
            name: url.lastPathComponent,
            contentType: type?.preferredMIMEType ?? "application/octet-stream",
            width: width,
            height: height,
            limit: limit
        )
    }

    public static func video(at url: URL, name: String, limit: Int?) async throws -> PreparedFile {
        let asset = AVURLAsset(url: url)
        var lastError: (any Error)?
        for preset in [AVAssetExportPreset1920x1080, AVAssetExportPreset1280x720] {
            do {
                let prepared = try await export(asset, preset: preset, name: name)
                if let limit, prepared.size > limit {
                    try? FileManager.default.removeItem(at: prepared.url)
                    lastError = PreparationError.tooLarge(limit: limit)
                    continue
                }
                return prepared
            } catch {
                lastError = error
            }
        }
        throw lastError ?? PreparationError.unreadable
    }

    private static func export(_ asset: AVURLAsset, preset: String, name: String) async throws -> PreparedFile {
        guard let session = AVAssetExportSession(asset: asset, presetName: preset) else { throw PreparationError.unreadable }
        session.shouldOptimizeForNetworkUse = true
        session.metadataItemFilter = .forSharing()
        let output = scratch("mp4")
        try await session.export(to: output, as: .mp4)
        var width: Int?
        var height: Int?
        if let track = try await AVURLAsset(url: output).loadTracks(withMediaType: .video).first {
            let (natural, transform) = try await track.load(.naturalSize, .preferredTransform)
            let size = natural.applying(transform)
            width = Int(abs(size.width).rounded())
            height = Int(abs(size.height).rounded())
        }
        return try finish(output, name: rename(name, to: "mp4"), contentType: "video/mp4", width: width, height: height, limit: nil)
    }

    private static func keep(_ data: Data, name: String, type: UTType, width: Int?, height: Int?, limit: Int?) throws -> PreparedFile {
        let output = scratch(type.preferredFilenameExtension ?? "bin")
        try data.write(to: output)
        return try finish(
            output,
            name: name,
            contentType: type.preferredMIMEType ?? "application/octet-stream",
            width: width,
            height: height,
            limit: limit
        )
    }

    private static func finish(_ url: URL, name: String, contentType: String, width: Int?, height: Int?, limit: Int?) throws -> PreparedFile {
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        if let limit, size > limit {
            try? FileManager.default.removeItem(at: url)
            throw PreparationError.tooLarge(limit: limit)
        }
        return PreparedFile(url: url, name: name, contentType: contentType, size: size, width: width, height: height)
    }

    private static func pixelSize(_ source: CGImageSource) -> (width: Int, height: Int)? {
        guard let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
            let width = properties[kCGImagePropertyPixelWidth] as? Int,
            let height = properties[kCGImagePropertyPixelHeight] as? Int
        else { return nil }
        let orientation = properties[kCGImagePropertyOrientation] as? UInt32 ?? 1
        return orientation >= 5 ? (height, width) : (width, height)
    }

    private static func scratch(_ pathExtension: String) -> URL {
        let folder = FileManager.default.temporaryDirectory.appending(path: "Prepared", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: UUID().uuidString).appendingPathExtension(pathExtension)
    }

    static func rename(_ name: String, to pathExtension: String) -> String {
        let base = (name as NSString).deletingPathExtension
        return "\(base.isEmpty ? "Photo" : base).\(pathExtension)"
    }
}
