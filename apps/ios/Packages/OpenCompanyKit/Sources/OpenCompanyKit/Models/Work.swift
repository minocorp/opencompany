import Foundation

public enum StatusCategory: String, OpenEnum, CaseIterable {
    case backlog, unstarted, started, completed, canceled, unknown

    public static let allCases: [StatusCategory] = [.started, .unstarted, .backlog, .completed, .canceled]

    public var isOpen: Bool {
        self == .backlog || self == .unstarted || self == .started
    }
}

public struct IssueStatus: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var category: StatusCategory
    public var color: String
    public var position: Int
}

public struct Team: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var name: String
    public var key: String
    public var cycleWeeks: Int?
    public var cyclesStartOn: String?
    public var statuses: [IssueStatus]

    public var usesCycles: Bool { cycleWeeks != nil }

    public func status(_ id: String) -> IssueStatus? {
        statuses.first { $0.id == id }
    }

    public var sortedStatuses: [IssueStatus] {
        statuses.sorted { $0.position < $1.position }
    }

    public var defaultStatus: IssueStatus? {
        sortedStatuses.first { $0.category == .unstarted } ?? sortedStatuses.first
    }
}

public struct Cycle: Codable, Hashable, Sendable, Identifiable {
    public enum Phase: Sendable {
        case past, current, upcoming
    }

    public struct Point: Codable, Hashable, Sendable {
        public var date: String
        public var scope: Int
        public var started: Int
        public var completed: Int
    }

    public var id: String
    public var teamId: String
    public var number: Int
    public var startsOn: String
    public var endsOn: String
    public var closedAt: Date?
    public var scope: Int
    public var started: Int
    public var completed: Int
    public var history: [Point]

    public var progress: Double {
        scope == 0 ? 0 : Double(completed) / Double(scope)
    }

    public func phase(on day: String) -> Phase {
        if closedAt != nil || endsOn < day { return .past }
        return startsOn <= day ? .current : .upcoming
    }
}

public enum Priority: Int, CaseIterable, Sendable, Identifiable {
    case none = 0, urgent = 1, high = 2, medium = 3, low = 4

    public var id: Int { rawValue }

    public var label: String {
        switch self {
        case .none: String(localized: "No priority")
        case .urgent: String(localized: "Urgent")
        case .high: String(localized: "High")
        case .medium: String(localized: "Medium")
        case .low: String(localized: "Low")
        }
    }

    public static let menuOrder: [Priority] = [.urgent, .high, .medium, .low, .none]
}

public struct Issue: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var identifier: String
    public var workspaceId: String
    public var teamId: String
    public var number: Int
    public var title: String
    public var description: String
    public var statusId: String
    public var priority: Int
    public var assigneeId: String?
    public var creatorId: String?
    public var parentId: String?
    public var dueDate: String?
    public var projectId: String?
    public var cycleId: String?
    public var labelIds: [String]
    public var channelId: String
    public var subIssueCount: Int
    public var commentCount: Int
    public var completedAt: Date?
    public var canceledAt: Date?
    public var createdAt: Date
    public var updatedAt: Date

    public var priorityLevel: Priority { Priority(rawValue: priority) ?? .none }
}

public struct IssueActivity: Codable, Hashable, Sendable, Identifiable {
    public enum Field: String, OpenEnum {
        case created, title, status, priority, assignee, labels, unknown
        case dueDate = "due_date"
        case parent, project, cycle
    }

    public var id: String
    public var issueId: String
    public var actorId: String?
    public var field: Field
    public var from: JSONValue?
    public var to: JSONValue?
    public var createdAt: Date
}

public struct IssueLabel: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var name: String
    public var color: String
}

public enum ProjectStatus: String, OpenEnum, CaseIterable {
    case planned, started, paused, completed, canceled, unknown

    public static let allCases: [ProjectStatus] = [.started, .planned, .paused, .completed, .canceled]

    public var label: String {
        switch self {
        case .planned: String(localized: "Planned")
        case .started: String(localized: "In progress")
        case .paused: String(localized: "Paused")
        case .completed: String(localized: "Completed")
        case .canceled: String(localized: "Canceled")
        case .unknown: String(localized: "Other")
        }
    }
}

public struct Project: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var name: String
    public var description: String
    public var status: ProjectStatus
    public var leadId: String?
    public var startDate: String?
    public var targetDate: String?
    public var scope: Int
    public var started: Int
    public var completed: Int
    public var updatedAt: Date

    public var progress: Double {
        scope == 0 ? 0 : Double(completed) / Double(scope)
    }
}

public struct Page: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var workspaceId: String
    public var parentId: String?
    public var position: String
    public var title: String
    public var icon: String?
    public var channelId: String
    public var updatedAt: Date
    public var markdown: String?
    public var snippet: String?

    public var displayTitle: String { title.isEmpty ? String(localized: "Untitled") : title }
}

public struct Favorite: Codable, Hashable, Sendable, Identifiable {
    public struct IssueSummary: Codable, Hashable, Sendable {
        public var id: String
        public var identifier: String
        public var title: String
        public var teamId: String
        public var statusId: String
    }

    public var id: String
    public var position: String
    public var channelId: String?
    public var documentId: String?
    public var issue: IssueSummary?
}

public enum InboxReason: String, OpenEnum {
    case mention, reply, comment, assigned, unknown
    case pageMention = "page_mention"
}

public struct InboxItem: Codable, Hashable, Sendable, Identifiable {
    public struct IssueRef: Codable, Hashable, Sendable {
        public var id: String
        public var identifier: String
        public var title: String
    }

    public struct DocumentRef: Codable, Hashable, Sendable {
        public var id: String
        public var title: String
        public var icon: String?
    }

    public var id: String
    public var reason: InboxReason
    public var actorId: String?
    public var readAt: Date?
    public var createdAt: Date
    public var message: Message?
    public var issue: IssueRef?
    public var document: DocumentRef?

    public var isUnread: Bool { readAt == nil }
}
