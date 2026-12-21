import Foundation

public struct NewChannel: Encodable, Sendable {
    public enum Visibility: String, Encodable, Sendable {
        case `public`, `private`
    }

    public var name: String
    public var kind: Visibility
    public var topic: String
    public var categoryId: String?

    public init(name: String, kind: Visibility, topic: String, categoryId: String?) {
        self.name = name
        self.kind = kind
        self.topic = topic
        self.categoryId = categoryId
    }

    public static func normalize(_ name: String) -> String {
        let lowered = name.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        var result = ""
        for character in lowered {
            if character.isLetter && character.isASCII || character.isNumber && character.isASCII || character == "_" {
                result.append(character)
            } else if character == "-" || character.isWhitespace || character == "." {
                if !result.isEmpty, result.last != "-" { result.append("-") }
            }
        }
        return String(result.prefix(80))
    }

    public static func isValid(_ name: String) -> Bool {
        name.range(of: "^[a-z0-9][a-z0-9_-]{0,79}$", options: .regularExpression) != nil
    }
}

extension API {
    public static func createChannel(_ workspaceId: String, _ channel: NewChannel) -> Endpoint<Channel> {
        Endpoint(.post, "/api/workspaces/\(workspaceId)/channels", body: channel)
    }

    public static func channelMembers(_ channelId: String) -> Endpoint<[ChannelMember]> {
        Endpoint(.get, "/api/channels/\(channelId)/members")
    }

    public static func addMember(_ userId: String, to channelId: String) -> Endpoint<Empty> {
        Endpoint(.post, "/api/channels/\(channelId)/members", body: ["userId": userId])
    }

    public static func leave(_ channelId: String) -> Endpoint<Empty> {
        Endpoint(.post, "/api/channels/\(channelId)/leave")
    }

    public static func updateChannel(_ channelId: String, name: String? = nil, topic: String? = nil) -> Endpoint<Channel> {
        Endpoint(.patch, "/api/channels/\(channelId)", body: present(["name": name, "topic": topic]))
    }

    public static func mute(_ channelId: String, _ muted: Bool) -> Endpoint<Channel> {
        Endpoint(.put, "/api/channels/\(channelId)/muted", body: ["muted": muted])
    }

    public static func hide(_ channelId: String, _ hidden: Bool) -> Endpoint<Channel> {
        Endpoint(.put, "/api/channels/\(channelId)/hidden", body: ["hidden": hidden])
    }

    public static func archive(_ channelId: String) -> Endpoint<Empty> {
        Endpoint(.post, "/api/channels/\(channelId)/archive")
    }

    public static func cycles(_ teamId: String) -> Endpoint<[Cycle]> {
        Endpoint(.get, "/api/teams/\(teamId)/cycles")
    }

    public static func createDocument(
        _ workspaceId: String,
        parentId: String?,
        title: String,
        icon: String?
    ) -> Endpoint<Page> {
        struct Body: Encodable {
            var parentId: String?
            var title: String
            var icon: String?
        }
        return Endpoint(
            .post,
            "/api/workspaces/\(workspaceId)/documents",
            body: Body(parentId: parentId, title: title, icon: icon)
        ).idempotent()
    }

    public static func updateDocument(_ documentId: String, title: String, icon: String?) -> Endpoint<Page> {
        let fields: [String: JSONValue] = ["title": .string(title), "icon": icon.map(JSONValue.string) ?? .null]
        return Endpoint(.patch, "/api/documents/\(documentId)", body: fields)
    }

    public static func deleteDocument(_ documentId: String) -> Endpoint<Empty> {
        Endpoint(.delete, "/api/documents/\(documentId)")
    }
}
