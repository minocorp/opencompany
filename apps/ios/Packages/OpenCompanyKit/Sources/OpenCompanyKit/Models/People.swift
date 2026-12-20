import Foundation

public enum Role: String, OpenEnum {
    case owner, admin, member, unknown
}

public enum MemberKind: String, OpenEnum {
    case human, bot, unknown
}

public struct PersonStatus: Codable, Hashable, Sendable {
    public var emoji: String?
    public var text: String
    public var expiresAt: Date?
}

public struct Me: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var kind: MemberKind
    public var name: String
    public var email: String?
    public var avatarId: String?
    public var status: PersonStatus?
    public var timeZone: String?
}

public struct Member: Codable, Hashable, Sendable, Identifiable {
    public var userId: String
    public var kind: MemberKind
    public var name: String
    public var email: String?
    public var role: Role
    public var avatarId: String?
    public var status: PersonStatus?
    public var timeZone: String?

    public var id: String { userId }

    public var handle: String {
        let local = email?.split(separator: "@").first.map(String.init)
        return (local ?? name).lowercased().replacingOccurrences(of: " ", with: "")
    }
}

public struct Workspace: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var slug: String
    public var logoId: String?
    public var role: Role
}
