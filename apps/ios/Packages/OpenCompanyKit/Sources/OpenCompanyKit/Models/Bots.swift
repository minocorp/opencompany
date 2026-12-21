import Foundation

public struct Bot: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var name: String
    public var description: String
    public var avatarId: String?
    public var blocked: Bool
    public var home: String?
}

public struct AppResource: Codable, Hashable, Sendable {
    public struct Policy: Codable, Hashable, Sendable {
        public var connectDomains: [String]
        public var resourceDomains: [String]
        public var frameDomains: [String]
    }

    public var uri: String
    public var text: String
    public var csp: Policy
}

public enum ToolSurface: String, OpenEnum {
    case slash, ui, app, voice, unknown
    case messageAction = "message_action"
    case issueAction = "issue_action"
}

public struct AvailableTool: Codable, Hashable, Sendable, Identifiable {
    public var botId: String
    public var botName: String
    public var name: String
    public var title: String?
    public var description: String

    public var id: String { "\(botId):\(name)" }

    public var label: String { title ?? name }
}

public struct ToolContext: Codable, Hashable, Sendable {
    public var channelId: String?
    public var threadId: String?
    public var messageId: String?
    public var issueId: String?
    public var elementId: String?
    public var formId: String?
    public var callId: String?
    public var home: Bool?

    public init(
        channelId: String? = nil,
        threadId: String? = nil,
        messageId: String? = nil,
        issueId: String? = nil,
        elementId: String? = nil,
        formId: String? = nil,
        callId: String? = nil,
        home: Bool? = nil
    ) {
        self.channelId = channelId
        self.threadId = threadId
        self.messageId = messageId
        self.issueId = issueId
        self.elementId = elementId
        self.formId = formId
        self.callId = callId
        self.home = home
    }
}

public struct ToolOutcome: Codable, Hashable, Sendable {
    public enum Status: String, OpenEnum {
        case completed, deferred, expired, offline, unknown
    }

    public struct Form: Hashable, Sendable {
        public var formId: String
        public var title: String
        public var ui: BotUI
    }

    public var callId: String
    public var status: Status
    public var result: [String: JSONValue]?

    public var reply: String? {
        guard let parts = result?["content"]?.array else { return nil }
        let text = parts.compactMap { $0["text"]?.string }.joined(separator: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? nil : text
    }

    public var isError: Bool {
        result?["isError"]?.bool == true
    }

    private var options: JSONValue? {
        result?["_meta"]?["opencompany"]
    }

    public var errors: [String: String]? {
        options?["errors"]?.object?.compactMapValues(\.string)
    }

    public var form: Form? {
        guard let form = options?["form"], let title = form["title"]?.string, let ui = form["ui"],
            let data = try? JSONEncoder.api.encode(ui), let decoded = try? JSONDecoder.api.decode(BotUI.self, from: data)
        else { return nil }
        return Form(formId: callId, title: title, ui: decoded)
    }
}
