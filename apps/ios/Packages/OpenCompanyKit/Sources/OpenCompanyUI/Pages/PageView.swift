import OpenCompanyKit
import SwiftUI
import UIKit

struct PageView: View {
    var documentId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(AccountSession.self) private var account
    @Environment(Router.self) private var router
    @Environment(\.openURL) private var openURL
    @State private var document = Live<Page?>(nil)
    @State private var failed = false
    @State private var editor: PageEditor?
    @State private var confirmLeave = false
    @State private var confirmDelete = false
    @State private var renaming = false
    @State private var error: String?

    var body: some View {
        Group {
            if let editor, let page = document.value {
                PageEditingView(page: page, editor: editor)
            } else {
                reader
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(editor != nil)
        .toolbar(.hidden, for: .tabBar)
        .toolbar { toolbar }
        .confirmationDialog("Some changes haven’t synced yet", isPresented: $confirmLeave, titleVisibility: .visible) {
            Button("Leave anyway", role: .destructive) { finishEditing() }
            Button("Keep editing", role: .cancel) {}
        } message: {
            Text("They’re kept on this device only until the connection comes back.")
        }
        .confirmationDialog("Delete this page?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive, action: delete)
        } message: {
            Text("Its subpages are deleted too.")
        }
        .sheet(isPresented: $renaming) {
            if let page = document.value { PageDetailsSheet(page: page, parentId: page.parentId) }
        }
        .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
            Button("OK", role: .cancel) {}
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

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        if let editor {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text(document.value?.displayTitle ?? "").font(.headline).lineLimit(1)
                    if let status = status(of: editor) {
                        Text(status).font(.caption).foregroundStyle(Color.ocMutedForeground)
                    }
                }
                .accessibilityElement(children: .combine)
            }
            ToolbarItemGroup(placement: .topBarTrailing) {
                if !editor.peers.isEmpty {
                    AvatarStack(userIds: editor.peers.map(\.id), size: 24)
                        .accessibilityLabel(editor.peers.map(\.name).formatted(.list(type: .and)))
                }
                Button("Done") {
                    if editor.unsynced { confirmLeave = true } else { finishEditing() }
                }
                .fontWeight(.semibold)
            }
        } else {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if account.options?.supportsPageEditor == true, document.value != nil {
                    Button("Edit") { editor = PageEditor(documentId: documentId, client: account.client) }
                }
                let favorite = directory.favorite(.document(documentId))
                Menu {
                    Button(favorite == nil ? "Add to favorites" : "Remove from favorites", systemImage: favorite == nil ? "star" : "star.slash") {
                        Task { try? await session.toggleFavorite(.document(documentId), existing: favorite) }
                    }
                    Button("New subpage", systemImage: "doc.badge.plus") { router.sheet = .newPage(parentId: documentId) }
                    Button("Rename", systemImage: "pencil") { renaming = true }
                    if let url = webURL {
                        Button("Copy link", systemImage: "link") { UIPasteboard.general.url = url }
                        Button("Open in browser", systemImage: "safari") { openURL(url) }
                    }
                    Button("Delete", systemImage: "trash", role: .destructive) { confirmDelete = true }
                } label: {
                    Label("More", systemImage: "ellipsis")
                }
            }
        }
    }

    private func status(of editor: PageEditor) -> String? {
        switch editor.sync {
        case .connecting: String(localized: "Connecting…")
        case .offline: String(localized: "Reconnecting…")
        case .connected, .synced: editor.unsynced ? String(localized: "Saving…") : nil
        }
    }

    private func finishEditing() {
        editor?.stop()
        editor = nil
        Task { try? await session.loadDocument(documentId) }
    }

    private func delete() {
        guard let page = document.value else { return }
        Task {
            do {
                try await session.delete(page)
                router.pop()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private var reader: some View {
        let children = directory.documents.filter { $0.parentId == documentId }.sorted { $0.position < $1.position }
        return ScrollView {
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
