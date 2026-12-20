import Foundation

public struct Draft: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var channelId: String
    public var threadId: String?
    public var alsoInChannel: Bool
    public var body: String
    public var createdAt: Date
    public var failed: Bool

    public init(channelId: String, threadId: String?, alsoInChannel: Bool, body: String, at date: Date = .now) {
        id = UUIDv7.make(at: date)
        self.channelId = channelId
        self.threadId = threadId
        self.alsoInChannel = alsoInChannel
        self.body = body
        createdAt = date
        failed = false
    }

    func renewed(at date: Date = .now) -> Draft {
        var copy = Draft(channelId: channelId, threadId: threadId, alsoInChannel: alsoInChannel, body: body, at: date)
        copy.failed = false
        return copy
    }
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
