import OpenCompanyKit
import SwiftUI

struct SearchView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(AccountSession.self) private var account
    @State private var text = ""
    @State private var results = SearchResults()
    @State private var searching = false
    @State private var searched = ""

    var body: some View {
        let query = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let channels = query.isEmpty ? [] : directory.channels.filter { channel in
            channel.archivedAt == nil && channel.isConversation && directory.title(of: channel).localizedCaseInsensitiveContains(query)
        }
        List {
            if !results.issues.isEmpty {
                Section {
                    ForEach(results.issues) { issue in
                        NavigationLink(value: Route.issue(issue.id)) {
                            HStack(alignment: .top, spacing: 12) {
                                StatusIcon(status: directory.status(of: issue), size: 22)
                                VStack(alignment: .leading, spacing: 3) {
                                    Highlighted(text: issue.title, query: searched).lineLimit(1)
                                    Text(issue.identifier).font(.footnote).foregroundStyle(Color.ocMutedForeground)
                                }
                            }
                        }
                        .listRowBackground(Color.ocBackground)
                        .listRowSeparator(.hidden)
                    }
                } header: { GroupHeading("Issues") }
            }
            if !results.messages.isEmpty {
                Section {
                    ForEach(results.messages) { message in
                        NavigationLink(value: directory.route(for: message)) {
                            HStack(alignment: .top, spacing: 12) {
                                Avatar(member: directory.member(message.authorId), userId: message.authorId ?? message.id, size: 26)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text("\(directory.name(message.authorId)) in \(directory.place(ofChannel: message.channelId).label) · \(Format.stamp(message.createdAt))")
                                        .font(.footnote)
                                        .foregroundStyle(Color.ocMutedForeground)
                                        .lineLimit(1)
                                    Highlighted(text: directory.preview(message.body), query: searched).lineLimit(3)
                                }
                            }
                        }
                        .listRowBackground(Color.ocBackground)
                        .listRowSeparator(.hidden)
                    }
                } header: { GroupHeading("Messages") }
            }
            if !results.documents.isEmpty {
                Section {
                    ForEach(results.documents) { document in
                        NavigationLink(value: Route.document(document.id)) {
                            HStack(alignment: .top, spacing: 12) {
                                DocumentIcon(icon: document.icon)
                                VStack(alignment: .leading, spacing: 3) {
                                    Highlighted(text: document.displayTitle, query: searched).lineLimit(1)
                                    if let snippet = document.snippet, !snippet.isEmpty {
                                        Highlighted(text: snippet, query: searched)
                                            .font(.footnote)
                                            .foregroundStyle(Color.ocMutedForeground)
                                            .lineLimit(2)
                                    }
                                }
                            }
                        }
                        .listRowBackground(Color.ocBackground)
                        .listRowSeparator(.hidden)
                    }
                } header: { GroupHeading("Pages") }
            }
            if !channels.isEmpty {
                Section {
                    ForEach(channels) { ChannelRow(channel: $0) }
                } header: { GroupHeading("Channels") }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if query.isEmpty {
                ContentUnavailableView("Search \(account.workspaces.value.first { $0.id == session.id }?.name ?? String(localized: "your workspace"))", systemImage: "magnifyingglass", description: Text("Find messages, issues and pages."))
            } else if !searching, searched == query, results.isEmpty, channels.isEmpty {
                ContentUnavailableView.search(text: query)
            }
        }
        .navigationTitle("Search")
        .searchable(text: $text, placement: .navigationBarDrawer(displayMode: .always), prompt: "Messages, issues and pages")
        .task(id: query) {
            guard !query.isEmpty else {
                results = SearchResults()
                searched = ""
                return
            }
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
            searching = true
            defer { searching = false }
            if let found = try? await session.search(query), !Task.isCancelled {
                results = found
                searched = query
            }
        }
    }
}

private struct Highlighted: View {
    var text: String
    var query: String

    var body: some View {
        Text(attributed)
    }

    private var attributed: AttributedString {
        var string = AttributedString(text)
        let words = query.split(separator: " ").map(String.init).filter { !$0.isEmpty }
        for word in words {
            var search = string.startIndex..<string.endIndex
            while let range = string[search].range(of: word, options: [.caseInsensitive, .diacriticInsensitive]) {
                string[range].backgroundColor = Color.ocHighlight.opacity(0.45)
                search = range.upperBound..<string.endIndex
            }
        }
        return string
    }
}
