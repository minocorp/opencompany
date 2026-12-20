import OpenCompanyKit
import SwiftUI

enum AppTab: Hashable {
    case home, inbox, issues, search
}

enum Route: Hashable {
    case channel(String)
    case thread(channel: String, root: String)
    case issue(String)
    case issueKey(String)
    case document(String)
    case project(String)
    case projects
    case team(String)
    case inbox
    case myIssues
    case search
}

enum Sheet: Identifiable, Hashable {
    case settings
    case newIssue(teamId: String?, projectId: String?)
    case newMessage

    var id: Self { self }
}

@MainActor
@Observable
final class Router {
    var tab = AppTab.home
    var home: [Route] = []
    var inbox: [Route] = []
    var issues: [Route] = []
    var search: [Route] = []
    var selection: Route? = .inbox
    var detail: [Route] = []
    var sheet: Sheet?
    var regular = false

    func open(_ route: Route) {
        if regular {
            detail.append(route)
            return
        }
        switch tab {
        case .home: home.append(route)
        case .inbox: inbox.append(route)
        case .issues: issues.append(route)
        case .search: search.append(route)
        }
    }

    func show(_ route: Route) {
        sheet = nil
        if regular {
            selection = Self.isRoot(route) ? route : nil
            detail = Self.isRoot(route) ? [] : [route]
            if case .thread(let channel, _) = route {
                selection = .channel(channel)
                detail = [route]
            }
            return
        }
        tab = .home
        switch route {
        case .thread(let channel, _): home = [.channel(channel), route]
        default: home = [route]
        }
    }

    func reset() {
        home = []
        inbox = []
        issues = []
        search = []
        detail = []
        selection = .inbox
        sheet = nil
    }

    private static func isRoot(_ route: Route) -> Bool {
        switch route {
        case .thread: false
        default: true
        }
    }
}

struct DeepLink: Hashable {
    var slug: String?
    var route: Route?
    var invitation: String?

    init?(path url: URL) {
        let parts = url.path().split(separator: "/").map(String.init)
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if parts.count == 2, parts[0] == "invite" {
            invitation = parts[1]
            return
        }
        guard let slug = parts.first else { return nil }
        self.slug = slug
        let rest = Array(parts.dropFirst())
        switch rest.count {
        case 2 where rest[0] == "c":
            if let thread = query.first(where: { $0.name == "thread" })?.value {
                route = .thread(channel: rest[1], root: thread)
            } else {
                route = .channel(rest[1])
            }
        case 2 where rest[0] == "issue": route = .issueKey(rest[1])
        case 2 where rest[0] == "doc": route = .document(rest[1])
        case 2 where rest[0] == "project": route = .project(rest[1])
        case 1 where rest[0] == "inbox": route = .inbox
        case 1 where rest[0] == "issues": route = .myIssues
        case 1 where rest[0] == "projects": route = .projects
        default: route = nil
        }
    }
}
