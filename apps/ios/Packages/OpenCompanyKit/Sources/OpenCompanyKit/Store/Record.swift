import Foundation

public protocol Record: Codable, Sendable, Equatable {
    static var kind: String { get }
    var key: String { get }
    var parent: String? { get }
    var thread: String? { get }
    var sort: String { get }
}

extension Record {
    public var parent: String? { nil }
    public var thread: String? { nil }
    public var sort: String { "" }
}

extension Record where Self: Identifiable, ID == String {
    public var key: String { id }
}

extension Workspace: Record {
    public static let kind = "workspace"
    public var sort: String { name.lowercased() }
}

extension Me: Record {
    public static let kind = "me"
    public var key: String { "me" }
}

extension Member: Record {
    public static let kind = "member"
    public var sort: String { name.lowercased() }
}

extension Channel: Record {
    public static let kind = "channel"
}

extension ChannelCategory: Record {
    public static let kind = "category"
    public var sort: String { position }
}

extension Message: Record {
    public static let kind = "message"
    public var parent: String? { showsInChannel ? channelId : nil }
    public var thread: String? { threadId }
    public var sort: String { ServerDate.format(createdAt) }
}

extension Draft: Record {
    public static let kind = "draft"
    public var parent: String? { threadId == nil || alsoInChannel ? channelId : nil }
    public var thread: String? { threadId }
    public var sort: String { ServerDate.format(createdAt) }
}

extension Team: Record {
    public static let kind = "team"
    public var sort: String { name.lowercased() }
}

extension IssueLabel: Record {
    public static let kind = "label"
    public var sort: String { name.lowercased() }
}

extension Project: Record {
    public static let kind = "project"
    public var sort: String { name.lowercased() }
}

extension Issue: Record {
    public static let kind = "issue"
    public var parent: String? { teamId }
}

extension IssueActivity: Record {
    public static let kind = "activity"
    public var parent: String? { issueId }
    public var sort: String { ServerDate.format(createdAt) }
}

extension Page: Record {
    public static let kind = "document"
    public var parent: String? { parentId }
    public var sort: String { position }
}

extension Favorite: Record {
    public static let kind = "favorite"
    public var sort: String { position }
}

extension InboxItem: Record {
    public static let kind = "inbox"
    public var sort: String { ServerDate.format(createdAt) }
}

extension Ephemeral: Record {
    public static let kind = "ephemeral"
    public var parent: String? { threadId == nil ? channelId : nil }
    public var thread: String? { threadId }
    public var sort: String { ServerDate.format(createdAt) }
}

extension Bot: Record {
    public static let kind = "bot"
    public var sort: String { name.lowercased() }
}

extension Cycle: Record {
    public static let kind = "cycle"
    public var parent: String? { teamId }
    public var sort: String { startsOn }
}

extension Call: Record {
    public static let kind = "call"
    public var parent: String? { channelId }
    public var sort: String { ServerDate.format(startedAt) }
}
