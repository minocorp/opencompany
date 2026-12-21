import Foundation

public struct Draft: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var channelId: String
    public var threadId: String?
    public var alsoInChannel: Bool
    public var body: String
    public var attachments: [DraftAttachment]
    public var createdAt: Date
    public var failed: Bool

    public init(
        channelId: String,
        threadId: String?,
        alsoInChannel: Bool,
        body: String,
        attachments: [DraftAttachment] = [],
        at date: Date = .now
    ) {
        id = UUIDv7.make(at: date)
        self.channelId = channelId
        self.threadId = threadId
        self.alsoInChannel = alsoInChannel
        self.body = body
        self.attachments = attachments
        createdAt = date
        failed = false
    }

    private enum Keys: String, CodingKey {
        case id, channelId, threadId, alsoInChannel, body, attachments, createdAt, failed
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: Keys.self)
        id = try container.decode(String.self, forKey: .id)
        channelId = try container.decode(String.self, forKey: .channelId)
        threadId = try container.decodeIfPresent(String.self, forKey: .threadId)
        alsoInChannel = try container.decode(Bool.self, forKey: .alsoInChannel)
        body = try container.decode(String.self, forKey: .body)
        attachments = try container.decodeIfPresent([DraftAttachment].self, forKey: .attachments) ?? []
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        failed = try container.decode(Bool.self, forKey: .failed)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: Keys.self)
        try container.encode(id, forKey: .id)
        try container.encode(channelId, forKey: .channelId)
        try container.encodeIfPresent(threadId, forKey: .threadId)
        try container.encode(alsoInChannel, forKey: .alsoInChannel)
        try container.encode(body, forKey: .body)
        try container.encode(attachments, forKey: .attachments)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(failed, forKey: .failed)
    }

    public var isReady: Bool {
        attachments.allSatisfy { $0.fileId != nil }
    }

    func renewed(at date: Date = .now) -> Draft {
        var copy = Draft(
            channelId: channelId,
            threadId: threadId,
            alsoInChannel: alsoInChannel,
            body: body,
            attachments: attachments,
            at: date
        )
        copy.failed = false
        return copy
    }
}

public struct DraftAttachment: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var contentType: String
    public var size: Int
    public var width: Int?
    public var height: Int?
    public var fileId: String?

    public init(id: String, name: String, contentType: String, size: Int, width: Int?, height: Int?, fileId: String? = nil) {
        self.id = id
        self.name = name
        self.contentType = contentType
        self.size = size
        self.width = width
        self.height = height
        self.fileId = fileId
    }

    public var isImage: Bool { Attachment.imageTypes.contains(contentType) }

    public var isVideo: Bool { Attachment.videoTypes.contains(contentType) }
}

public enum UUIDv7 {
    public static func make(at date: Date = .now) -> String {
        let milliseconds = UInt64(max(0, date.timeIntervalSince1970 * 1000))
        var bytes = [UInt8](repeating: 0, count: 16)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        for index in 0..<6 {
            bytes[index] = UInt8(truncatingIfNeeded: milliseconds >> (8 * (5 - index)))
        }
        bytes[6] = (bytes[6] & 0x0F) | 0x70
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        let hex = bytes.map { String(format: "%02x", $0) }.joined()
        let parts = [hex.prefix(8), hex.dropFirst(8).prefix(4), hex.dropFirst(12).prefix(4), hex.dropFirst(16).prefix(4), hex.dropFirst(20)]
        return parts.joined(separator: "-")
    }
}
