import OpenCompanyKit
import SwiftUI
import UIKit

struct PageView: View {
    var documentId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(AccountSession.self) private var account
    @Environment(\.openURL) private var openURL
    @State private var document = Live<Page?>(nil)
    @State private var failed = false

    var body: some View {
        let children = directory.documents.filter { $0.parentId == documentId }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let document = document.value {
                    if let icon = document.icon, !icon.isEmpty {
                        Text(icon).font(.system(size: 44))
                    }
                    Text(document.displayTitle)
                        .font(.largeTitle.bold())
                        .accessibilityAddTraits(.isHeader)
                    if let markdown = document.markdown {
                        MarkdownView(source: directory.markdown(Self.withoutTitle(markdown, title: document.title)))
                    } else if failed {
                        Text("Couldn’t load this page.").foregroundStyle(Color.ocMutedForeground)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    }
                    if !children.isEmpty {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Pages").font(.headline).padding(.bottom, 6)
                            ForEach(children) { child in
                                NavigationLink(value: Route.document(child.id)) {
                                    HStack(spacing: 12) {
                                        DocumentIcon(icon: child.icon)
                                        Text(child.displayTitle).foregroundStyle(Color.ocForeground)
                                        Spacer()
                                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Color.ocMutedForeground)
                                    }
                                    .padding(.vertical, 10)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.top, 12)
                    }
                }
            }
            .frame(maxWidth: 720, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
        }
        .background(Color.ocBackground)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                let favorite = directory.favorite(.document(documentId))
                Button(favorite == nil ? "Add to favorites" : "Remove from favorites", systemImage: favorite == nil ? "star" : "star.fill") {
                    Task { try? await session.toggleFavorite(.document(documentId), existing: favorite) }
                }
                if let url = webURL {
                    Menu {
                        Button("Edit in browser", systemImage: "safari") { openURL(url) }
                        Button("Copy link", systemImage: "link") { UIPasteboard.general.url = url }
                    } label: {
                        Label("More", systemImage: "ellipsis")
                    }
                }
            }
        }
        .onAppear {
            let scope = session.id
            let documentId = documentId
            document.observe(session.store) { db in try db.fetchOne(Page.self, key: documentId, in: scope) }
        }
        .task(id: session.generation) {
            do {
                try await session.loadDocument(documentId)
            } catch {
                failed = true
            }
        }
    }

    private var webURL: URL? {
        guard let slug = account.workspaces.value.first(where: { $0.id == session.id })?.slug else { return nil }
        return account.account.server.appending(path: "\(slug)/doc/\(documentId)")
    }

    static func withoutTitle(_ markdown: String, title: String) -> String {
        let lines = markdown.split(separator: "\n", omittingEmptySubsequences: false)
        guard let first = lines.first(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }),
              first.trimmingCharacters(in: .whitespaces) == "# \(title)"
        else { return markdown }
        var remaining = lines
        if let index = remaining.firstIndex(of: first) { remaining.remove(at: index) }
        return remaining.joined(separator: "\n")
    }
}
