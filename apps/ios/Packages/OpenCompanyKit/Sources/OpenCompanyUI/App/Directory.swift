import OpenCompanyKit
import SwiftUI

enum Place: Hashable {
    case channel(String)
    case direct(String)
    case issue(Issue)
    case document(Page)
    case unknown

    var label: String {
        switch self {
        case .channel(let name): "#\(name)"
        case .direct(let names): names
        case .issue(let issue): issue.identifier
        case .document(let document): document.displayTitle
        case .unknown: String(localized: "a conversation")
        }
    }
}

@MainActor
@Observable
final class Directory {
    let workspaceId: String
    let meId: String
    private let members: Live<[String: Member]>
    private let channelList: Live<[Channel]>
    private let categoryList: Live<[ChannelCategory]>
    private let teamList: Live<[Team]>
    private let labelList: Live<[IssueLabel]>
    private let projectList: Live<[Project]>
    private let favoriteList: Live<[Favorite]>
    private let documentList: Live<[Page]>
    private let issueChannels: Live<[String: Issue]>
    private let botList: Live<[String: Bot]>

    init(session: WorkspaceSession) {
        let scope = session.id
        let store = session.store
        workspaceId = scope
        meId = session.meId
        members = Live(store, initial: [:]) { db in
            Dictionary(try db.fetch(Member.self, in: scope).map { ($0.userId, $0) }, uniquingKeysWith: { $1 })
        }
        channelList = Live(store, initial: []) { db in try db.fetch(Channel.self, in: scope) }
        categoryList = Live(store, initial: []) { db in try db.fetch(ChannelCategory.self, in: scope) }
        teamList = Live(store, initial: []) { db in try db.fetch(Team.self, in: scope) }
        labelList = Live(store, initial: []) { db in try db.fetch(IssueLabel.self, in: scope) }
        projectList = Live(store, initial: []) { db in try db.fetch(Project.self, in: scope) }
        favoriteList = Live(store, initial: []) { db in try db.fetch(Favorite.self, in: scope) }
        documentList = Live(store, initial: []) { db in try db.fetch(Page.self, in: scope) }
        issueChannels = Live(store, initial: [:]) { db in
            Dictionary(try db.fetch(Issue.self, in: scope).map { ($0.channelId, $0) }, uniquingKeysWith: { $1 })
        }
        botList = Live(store, initial: [:]) { db in
            Dictionary(try db.fetch(Bot.self, in: scope).map { ($0.id, $0) }, uniquingKeysWith: { $1 })
        }
    }

    var people: [Member] { members.value.values.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending } }
    var channels: [Channel] { channelList.value }
    var categories: [ChannelCategory] { categoryList.value }
    var teams: [Team] { teamList.value }
    var labels: [IssueLabel] { labelList.value }
    var projects: [Project] { projectList.value }
    var favorites: [Favorite] { favoriteList.value }
    var documents: [Page] { documentList.value }

    func member(_ id: String?) -> Member? {
        id.flatMap { members.value[$0] }
    }

    func name(_ id: String?) -> String {
        member(id)?.name ?? String(localized: "Someone")
    }

    func channel(_ id: String?) -> Channel? {
        channels.first { $0.id == id }
    }

    func team(_ id: String?) -> Team? {
        teams.first { $0.id == id }
    }

    func label(_ id: String) -> IssueLabel? {
        labels.first { $0.id == id }
    }

    func project(_ id: String?) -> Project? {
        projects.first { $0.id == id }
    }

    func document(_ id: String?) -> Page? {
        documents.first { $0.id == id }
    }

    func place(ofChannel channelId: String) -> Place {
        if let channel = channel(channelId) {
            return channel.kind == .direct ? .direct(title(of: channel)) : .channel(channel.name ?? "channel")
        }
        if let issue = issueChannels.value[channelId] { return .issue(issue) }
        if let document = documents.first(where: { $0.channelId == channelId }) { return .document(document) }
        return .unknown
    }

    func issueSummary(_ id: String) -> Issue? {
        issueChannels.value.values.first { $0.id == id }
    }

    func route(for message: Message) -> Route {
        switch place(ofChannel: message.channelId) {
        case .issue(let issue): return .issue(issue.id)
        case .document(let document): return .document(document.id)
        default:
            if let thread = message.threadId { return .thread(channel: message.channelId, root: thread) }
            return .channel(message.channelId)
        }
    }

    func status(of issue: Issue) -> IssueStatus? {
        team(issue.teamId)?.status(issue.statusId)
    }

    func favorite(_ target: FavoriteTarget) -> Favorite? {
        favorites.first { favorite in
            switch target {
            case .channel(let id): favorite.channelId == id
            case .document(let id): favorite.documentId == id
            case .issue(let id): favorite.issue?.id == id
            }
        }
    }

    func bot(_ id: String?) -> Bot? {
        id.flatMap { botList.value[$0] }
    }

    var bots: [Bot] { botList.value.values.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending } }

    func homeBot(of channel: Channel) -> Bot? {
        guard channel.kind == .direct else { return nil }
        let others = others(in: channel)
        guard others.count == 1, let bot = bot(others.first), bot.home != nil, !bot.blocked else { return nil }
        return bot
    }

    func others(in channel: Channel) -> [String] {
        let others = channel.participantIds.filter { $0 != meId }
        return others.isEmpty ? [meId] : others
    }

    func title(of channel: Channel) -> String {
        switch channel.kind {
        case .direct:
            others(in: channel).map { name($0) }.formatted(.list(type: .and, width: .short))
        default:
            channel.name ?? String(localized: "Untitled")
        }
    }

    func plain(_ body: String) -> String {
        Mentions.plain(body) { name($0) }
    }

    func preview(_ body: String) -> String {
        Mentions.preview(body) { name($0) }
    }

    func markdown(_ body: String) -> String {
        Mentions.markdown(body) { name($0) }
    }
}
