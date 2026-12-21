import OpenCompanyKit
import SwiftUI

struct Composer: View {
    var placeholder: String
    var channelId: String
    var threadId: String?
    var channelName: String?
    var tray: AttachmentTray?
    @Binding var editing: Message?
    var send: (String, Bool, [DraftAttachment]) -> Void
    var save: (Message, String) -> Void
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @State private var text = ""
    @State private var selection: TextSelection?
    @State private var mentioned: [Mentioned] = []
    @State private var alsoInChannel = false
    @FocusState private var focused: Bool

    struct Mentioned: Hashable {
        var name: String
        var id: String
    }

    var body: some View {
        let query = mentionQuery
        VStack(alignment: .leading, spacing: 8) {
            if let query, !candidates(query.query).isEmpty {
                MentionSuggestions(people: candidates(query.query)) { member in
                    pick(member, replacing: query.range)
                }
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            if let editing {
                HStack {
                    Label("Editing message", systemImage: "pencil")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Color.ocMutedForeground)
                    Spacer()
                    Button("Cancel") { cancelEdit(editing) }
                        .font(.footnote.weight(.semibold))
                }
                .padding(.horizontal, 6)
            }
            VStack(alignment: .leading, spacing: 0) {
                if let tray, editing == nil, !tray.isEmpty || tray.notice != nil {
                    AttachmentTrayView(tray: tray)
                        .padding(.leading, 6)
                        .padding(.top, 4)
                }
                HStack(alignment: .bottom, spacing: 4) {
                if let tray, editing == nil {
                    AttachmentMenu(tray: tray)
                        .padding(.bottom, 3)
                }
                TextField(placeholder, text: $text, selection: $selection, axis: .vertical)
                    .lineLimit(1...6)
                    .focused($focused)
                    .padding(.vertical, 9)
                    .padding(.leading, tray == nil || editing != nil ? 6 : 0)
                    .onChange(of: text) { old, new in
                        if !new.isEmpty, new.count > old.count, editing == nil { session.noteTyping(in: channelId, thread: threadId) }
                    }
                Button(action: submit) {
                    Image(systemName: editing == nil ? "arrow.up" : "checkmark")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(canSend ? Color.ocPrimaryForeground : Color.ocMutedForeground)
                        .frame(width: 34, height: 34)
                        .background(canSend ? Color.ocPrimary : Color.ocMuted, in: .circle)
                }
                .buttonStyle(.plain)
                .disabled(!canSend)
                .padding(.bottom, 3)
                .accessibilityLabel(editing == nil ? "Send" : "Save")
                }
            }
            .padding(.leading, tray == nil || editing != nil ? 12 : 4)
            .padding(.trailing, 5)
            .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 22, style: .continuous))
            if threadId != nil, editing == nil, let channelName {
                Toggle(isOn: $alsoInChannel) {
                    Text("Also send to \(channelName)")
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                }
                .toggleStyle(CheckToggleStyle())
                .padding(.horizontal, 8)
            }
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 8)
        .animation(.snappy(duration: 0.2), value: query?.query)
        .onChange(of: editing) { _, message in
            guard let message else { return }
            text = directory.plain(message.body)
            mentioned = Mentions.ids(in: message.body).map { Mentioned(name: directory.name($0), id: $0) }
            focused = true
        }
    }

    private var canSend: Bool {
        let written = !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        guard editing == nil, let tray else { return written }
        return (written || !tray.isEmpty) && !tray.isPreparing
    }

    private var cursor: String.Index? {
        guard let selection else { return text.endIndex }
        switch selection.indices {
        case .selection(let range): return range.isEmpty ? range.lowerBound : nil
        default: return nil
        }
    }

    private var mentionQuery: (query: String, range: Range<String.Index>)? {
        guard focused, let cursor, cursor <= text.endIndex else { return nil }
        return Mentions.query(in: text, before: cursor)
    }

    private func candidates(_ query: String) -> [Member] {
        let needle = query.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
        let people = directory.people.filter { $0.userId != session.meId }
        guard !needle.isEmpty else { return Array(people.prefix(6)) }
        func score(_ member: Member) -> Int? {
            let name = member.name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
            if name.hasPrefix(needle) || member.handle.hasPrefix(needle) { return 0 }
            if name.split(separator: " ").contains(where: { $0.hasPrefix(needle) }) { return 1 }
            if name.contains(needle) { return 2 }
            return nil
        }
        return people.compactMap { member in score(member).map { (member, $0) } }
            .sorted { $0.1 < $1.1 }
            .prefix(6)
            .map(\.0)
    }

    private func pick(_ member: Member, replacing range: Range<String.Index>) {
        let insertion = "@\(member.name) "
        let start = text.distance(from: text.startIndex, to: range.lowerBound)
        text.replaceSubrange(range, with: insertion)
        if !mentioned.contains(where: { $0.id == member.userId }) {
            mentioned.append(Mentioned(name: member.name, id: member.userId))
        }
        let index = text.index(text.startIndex, offsetBy: start + insertion.count)
        selection = TextSelection(insertionPoint: index)
    }

    private func submit() {
        guard canSend else { return }
        let encoded = Mentions.encode(text, mentioning: mentioned.map { ($0.name, $0.id) })
        if let editing {
            save(editing, encoded)
            self.editing = nil
        } else {
            send(encoded, alsoInChannel, tray?.take() ?? [])
        }
        text = ""
        mentioned = []
        alsoInChannel = false
        selection = nil
    }

    private func cancelEdit(_ message: Message) {
        editing = nil
        text = ""
        mentioned = []
    }
}

struct MentionSuggestions: View {
    var people: [Member]
    var pick: (Member) -> Void
    @Environment(WorkspaceSession.self) private var session

    var body: some View {
        VStack(spacing: 0) {
            ForEach(people) { member in
                Button {
                    pick(member)
                } label: {
                    HStack(spacing: 10) {
                        Avatar(member: member, userId: member.userId, size: 28, online: session.online.contains(member.userId))
                        Text(member.name).font(.body.weight(.medium)).foregroundStyle(Color.ocForeground)
                        Text(member.handle).font(.subheadline).foregroundStyle(Color.ocMutedForeground)
                        Spacer()
                    }
                    .padding(.horizontal, 14)
                    .frame(height: 46)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.vertical, 4)
        .glassEffect(.regular, in: .rect(cornerRadius: 20, style: .continuous))
    }
}

struct CheckToggleStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button {
            configuration.isOn.toggle()
        } label: {
            HStack(spacing: 8) {
                Image(systemName: configuration.isOn ? "checkmark.square.fill" : "square")
                    .foregroundStyle(configuration.isOn ? Color.ocForeground : Color.ocMutedForeground)
                configuration.label
            }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(configuration.isOn ? [.isSelected] : [])
    }
}
