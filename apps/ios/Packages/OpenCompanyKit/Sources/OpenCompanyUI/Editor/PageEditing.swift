import OpenCompanyKit
import PhotosUI
import SwiftUI
import UIKit

struct PageEditingView: View {
    var page: Page
    var editor: PageEditor
    @Environment(WorkspaceSession.self) private var session
    @Environment(AccountSession.self) private var account
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.openURL) private var openURL
    @Environment(\.colorScheme) private var colorScheme
    @State private var photo: PhotosPickerItem?
    @State private var renaming = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                renaming = true
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    if let icon = page.icon, !icon.isEmpty {
                        Text(icon).font(.system(size: 30))
                    }
                    Text(page.displayTitle)
                        .font(.title.bold())
                        .foregroundStyle(Color.ocForeground)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(.plain)
            .accessibilityHint("Renames the page")
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 4)
            if let notice = editor.notice {
                Label(notice, systemImage: "exclamationmark.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(Color.ocDestructive)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 4)
            }
            ZStack {
                EditorSurface(editor: editor)
                    .opacity(editor.ready && editor.failure == nil ? 1 : 0)
                if let failure = editor.failure {
                    ContentUnavailableView("The editor couldn’t open", systemImage: "exclamationmark.triangle", description: Text(failure))
                } else if !editor.ready {
                    ProgressView()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxWidth: 760)
        .frame(maxWidth: .infinity)
        .background(Color.ocBackground)
        .sheet(item: Binding { editor.picking == .image ? nil : editor.picking } set: { editor.picking = $0 }) { picking in
            switch picking {
            case .issue:
                ChoiceSheet(title: String(localized: "Link an issue"), source: .issues, options: [], multiple: false, selected: []) { _ in }
                    .onIssue { editor.insert($0) }
            default:
                ChoiceSheet(title: String(localized: "Mention someone"), source: .members, options: [], multiple: false, selected: []) { ids in
                    if let member = ids.first.flatMap(directory.member) { editor.insert(member) }
                }
            }
        }
        .photosPicker(
            isPresented: Binding { editor.picking == .image } set: { if !$0 { editor.picking = nil } },
            selection: $photo,
            matching: .images,
            preferredItemEncoding: .current
        )
        .onChange(of: photo) { _, item in
            guard let item else { return }
            photo = nil
            Task { await upload(item) }
        }
        .sheet(isPresented: $renaming) {
            PageDetailsSheet(page: page, parentId: page.parentId)
        }
        .onAppear(perform: prepare)
    }

    private func prepare() {
        editor.people = directory.people
        let documentId = page.id
        let user: JSONValue = ["id": .string(session.meId), "name": .string(account.me.value?.name ?? account.account.name)]
        let people = JSONValue.array(directory.people.map { ["id": .string($0.userId), "name": .string($0.name)] })
        editor.handshake = { [editor, colorScheme] in
            [
                "type": "init",
                "documentId": .string(documentId),
                "user": user,
                "appearance": editor.appearance(scheme: colorScheme),
                "editable": true,
                "placeholder": .string(String(localized: "Write something, or type @ to mention someone")),
                "people": people,
            ]
        }
        editor.onOpenLink = { url in
            if url.host() == account.account.server.host(), let link = DeepLink(path: url), let route = link.route {
                router.open(route)
            } else if ["http", "https", "mailto"].contains(url.scheme ?? "") {
                openURL(url)
            }
        }
    }

    private func upload(_ item: PhotosPickerItem) async {
        guard let data = try? await item.loadTransferable(type: Data.self) else { return }
        let type = item.supportedContentTypes.first { $0.conforms(to: .image) }
        let name = "Image.\(type?.preferredFilenameExtension ?? "jpg")"
        let limit = account.uploadLimit
        let owner = account.account
        let workspaceId = session.id
        let documentId = page.id
        editor.notice = nil
        editor.uploading += 1
        defer { editor.uploading -= 1 }
        do {
            let job = try await Task.detached(priority: .userInitiated) {
                let prepared = try MediaPreparation.image(data, name: name, type: type, limit: limit)
                return try Uploads.app.stage(prepared, account: owner, workspaceId: workspaceId, documentId: documentId)
            }.value
            while true {
                try await Task.sleep(for: .milliseconds(300))
                guard let current = UploadMonitor.shared.job(job.id) else { throw PreparationError.unreadable }
                if let fileId = current.fileId {
                    editor.insertImage(id: fileId, name: current.name)
                    UploadStore.remove([job.id])
                    return
                }
                if current.failure != nil {
                    UploadStore.remove([job.id])
                    throw current.failure == .tooLarge ? PreparationError.tooLarge(limit: limit) : PreparationError.unreadable
                }
            }
        } catch PreparationError.tooLarge(let limit) {
            editor.notice = String(localized: "Images can be up to \(Int64(limit).formatted(.byteCount(style: .file)))")
        } catch {
            editor.notice = String(localized: "The image couldn’t be uploaded")
        }
    }
}

struct EditorToolbar: View {
    var editor: PageEditor

    var body: some View {
        HStack(spacing: 4) {
            if editor.mention != nil {
                mentions
            } else {
                ScrollView(.horizontal) {
                    HStack(spacing: 2) {
                        styleMenu
                        mark("bold", "bold", "Bold")
                        mark("italic", "italic", "Italic")
                        mark("strike", "strikethrough", "Strikethrough")
                        mark("code", "chevron.left.forwardslash.chevron.right", "Code")
                        separator
                        block("taskList", "checklist", "Checklist")
                        block("bulletList", "list.bullet", "Bulleted list")
                        block("orderedList", "list.number", "Numbered list")
                        separator
                        tool("at", "Mention someone") { editor.picking = .person }
                        tool("circle.dashed.inset.filled", "Link an issue") { editor.picking = .issue }
                        if editor.uploading > 0 {
                            ProgressView().frame(width: 40, height: 40)
                        } else {
                            tool("photo", "Add an image") { editor.picking = .image }
                        }
                        separator
                        tool("arrow.uturn.backward", "Undo", enabled: editor.canUndo) { editor.command("undo") }
                        tool("arrow.uturn.forward", "Redo", enabled: editor.canRedo) { editor.command("redo") }
                    }
                    .padding(.horizontal, 4)
                }
                .scrollIndicators(.hidden)
            }
            Rectangle().fill(Color.ocBorder).frame(width: 1, height: 24)
            tool("keyboard.chevron.compact.down", "Hide keyboard") {
                editor.command("blur")
                editor.webView?.endEditing(true)
            }
            .padding(.trailing, 4)
        }
        .frame(height: 52)
        .tint(Color.ocForeground)
    }

    private var mentions: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                if editor.candidates.isEmpty {
                    Text("No one matches").font(.subheadline).foregroundStyle(Color.ocMutedForeground)
                }
                ForEach(editor.candidates) { member in
                    Button {
                        editor.insert(member)
                    } label: {
                        HStack(spacing: 6) {
                            Avatar(member: member, userId: member.userId, size: 24)
                            Text(member.name).font(.subheadline.weight(.medium)).foregroundStyle(Color.ocForeground)
                        }
                        .padding(.leading, 4)
                        .padding(.trailing, 12)
                        .frame(height: 36)
                        .background(Color.ocMuted, in: .capsule)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 10)
        }
        .scrollIndicators(.hidden)
    }

    private var styleMenu: some View {
        Menu {
            Picker("Text style", selection: Binding { editor.block } set: { editor.format($0) }) {
                Text("Text").tag("paragraph")
                Text("Heading 1").tag("heading1")
                Text("Heading 2").tag("heading2")
                Text("Heading 3").tag("heading3")
                Label("Quote", systemImage: "text.quote").tag("blockquote")
                Label("Code block", systemImage: "curlybraces").tag("codeBlock")
            }
        } label: {
            Image(systemName: "textformat.size")
                .font(.system(size: 17, weight: .medium))
                .frame(width: 40, height: 40)
                .background(editor.block.hasPrefix("heading") ? Color.ocMuted : Color.clear, in: .rect(cornerRadius: 10, style: .continuous))
        }
        .accessibilityLabel("Text style")
    }

    private var separator: some View {
        Rectangle().fill(Color.ocBorder).frame(width: 1, height: 20).padding(.horizontal, 4)
    }

    private func mark(_ name: String, _ symbol: String, _ label: LocalizedStringKey) -> some View {
        toggle(symbol, label, active: editor.marks.contains(name)) { editor.format(name) }
    }

    private func block(_ name: String, _ symbol: String, _ label: LocalizedStringKey) -> some View {
        toggle(symbol, label, active: editor.block == name) { editor.format(name) }
    }

    private func toggle(_ symbol: String, _ label: LocalizedStringKey, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 17, weight: active ? .semibold : .medium))
                .foregroundStyle(Color.ocForeground)
                .frame(width: 40, height: 40)
                .background(active ? Color.ocMuted : Color.clear, in: .rect(cornerRadius: 10, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func tool(_ symbol: String, _ label: LocalizedStringKey, enabled: Bool = true, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(enabled ? Color.ocForeground : Color.ocMutedForeground.opacity(0.5))
                .frame(width: 40, height: 40)
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityLabel(label)
    }
}

struct PageDetailsSheet: View {
    var page: Page?
    var parentId: String?
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var icon = ""
    @State private var saving = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 12) {
                        TextField("📄", text: $icon)
                            .font(.system(size: 28))
                            .multilineTextAlignment(.center)
                            .frame(width: 52, height: 52)
                            .background(Color.ocMuted, in: .rect(cornerRadius: 12, style: .continuous))
                            .onChange(of: icon) { _, value in
                                if value.count > 1, let last = value.last { icon = String(last) }
                            }
                            .accessibilityLabel("Icon")
                        TextField("Untitled", text: $title)
                            .font(.title3.weight(.semibold))
                            .focused($focused)
                            .submitLabel(.done)
                            .onSubmit(save)
                    }
                } footer: {
                    Text("Use any emoji as the icon.")
                }
                if page == nil, let parent = directory.document(parentId) {
                    Section {
                        LabeledContent("Inside", value: parent.displayTitle)
                    }
                }
            }
            .navigationTitle(page == nil ? "New page" : "Rename page")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button(page == nil ? "Create" : "Save", action: save)
                    }
                }
            }
            .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
                Button("OK", role: .cancel) {}
            }
            .onAppear {
                title = page?.title ?? ""
                icon = page?.icon ?? ""
                focused = true
            }
        }
        .presentationDetents([.medium])
    }

    private func save() {
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let emoji = icon.trimmingCharacters(in: .whitespacesAndNewlines)
        saving = true
        Task {
            defer { saving = false }
            do {
                if let page {
                    try await session.rename(page, to: trimmed, icon: emoji.isEmpty ? nil : emoji)
                    dismiss()
                } else {
                    let created = try await session.createPage(under: parentId, title: trimmed, icon: emoji.isEmpty ? nil : emoji)
                    dismiss()
                    router.open(.document(created.id))
                }
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
