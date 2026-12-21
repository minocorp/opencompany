import OpenCompanyKit
import SwiftUI

struct CallPanel: View {
    enum Tab: String, Identifiable, Hashable {
        case people, chat

        var id: Self { self }
    }

    let calls: any CallService
    @State var tab: Tab
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                switch tab {
                case .people: CallPeople(calls: calls)
                case .chat: CallChat(calls: calls)
                }
            }
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Picker("Section", selection: $tab) {
                        Text("People").tag(Tab.people)
                        Text("Chat").tag(Tab.chat)
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 220)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

private struct CallPeople: View {
    let calls: any CallService
    @Environment(Directory.self) private var directory
    @State private var inviting: String?

    var body: some View {
        let call = calls.call
        let present = (call?.participants ?? []).filter { $0.present && !$0.bot }
        let seats = call?.bots ?? []
        let seated = Set(seats.map(\.botId))
        let invitable = directory.bots.filter { !$0.blocked && !seated.contains($0.id) }
        let muted = Set(calls.tiles.filter(\.muted).map(\.id))
        let speaking = Set(calls.tiles.filter(\.speaking).map(\.id))
        List {
            if !calls.requests.isEmpty {
                Section("Asking to join") {
                    ForEach(calls.requests) { request in
                        HStack(spacing: 12) {
                            Avatar(member: nil, userId: request.userId, size: 32)
                            Text(request.name).lineLimit(1)
                            Spacer()
                            Button("Deny") { Task { await calls.decide(request, admit: false) } }
                                .buttonStyle(.bordered)
                            Button("Admit") { Task { await calls.decide(request, admit: true) } }
                                .buttonStyle(.borderedProminent)
                                .tint(Color.ocSuccess)
                        }
                        .controlSize(.small)
                    }
                }
            }
            Section("In the call") {
                ForEach(present) { person in
                    HStack(spacing: 12) {
                        Avatar(member: directory.member(person.userId), userId: person.userId, size: 32)
                            .overlay {
                                Circle().strokeBorder(Color.ocSuccess, lineWidth: speaking.contains(person.userId) ? 2 : 0)
                            }
                        VStack(alignment: .leading, spacing: 1) {
                            Text(person.userId == calls.meId ? String(localized: "\(person.name) (you)") : person.name)
                                .lineLimit(1)
                            if person.guest {
                                Text("Guest").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        Spacer()
                        if muted.contains(person.userId) {
                            Image(systemName: "mic.slash.fill")
                                .foregroundStyle(.secondary)
                                .accessibilityLabel("Muted")
                        }
                    }
                }
            }
            if !seats.isEmpty || !invitable.isEmpty {
                Section {
                    ForEach(seats) { seat in
                        BotSeatRow(calls: calls, seat: seat, present: call?.participants.contains { $0.userId == seat.botId && $0.present } == true)
                    }
                    if !invitable.isEmpty {
                        Menu {
                            ForEach(invitable) { bot in
                                Button(bot.name) {
                                    inviting = bot.id
                                    Task {
                                        await calls.invite(bot)
                                        inviting = nil
                                    }
                                }
                            }
                        } label: {
                            HStack {
                                Label("Invite a bot", systemImage: "plus")
                                if inviting != nil {
                                    Spacer()
                                    ProgressView()
                                }
                            }
                        }
                        .disabled(inviting != nil)
                    }
                } header: {
                    Text("Bots")
                } footer: {
                    Text("Bots hear the call while listening is on. They only see your camera and screen if you allow it.")
                }
            }
            if let notice = calls.notice {
                Section {
                    Label(notice, systemImage: "info.circle")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}

private struct BotSeatRow: View {
    let calls: any CallService
    let seat: Call.Seat
    let present: Bool
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(spacing: 12) {
            Avatar(member: directory.member(seat.botId), userId: seat.botId, size: 32)
                .opacity(present ? 1 : 0.5)
            VStack(alignment: .leading, spacing: 1) {
                Text(seat.name).lineLimit(1)
                Text(status)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Menu {
                Toggle(isOn: Binding { seat.listening } set: { value in Task { await calls.update(seat, listening: value, muted: nil) } }) {
                    Label("Listening", systemImage: "ear")
                }
                Toggle(isOn: Binding { seat.muted } set: { value in Task { await calls.update(seat, listening: nil, muted: value) } }) {
                    Label("Muted", systemImage: "speaker.slash")
                }
                Divider()
                Button("Remove from call", systemImage: "xmark.circle", role: .destructive) {
                    Task { await calls.remove(seat) }
                }
            } label: {
                Image(systemName: "ellipsis.circle")
                    .font(.title3)
                    .foregroundStyle(.secondary)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("Options for \(seat.name)")
        }
    }

    private var status: String {
        guard present else { return String(localized: "Joining…") }
        return [
            seat.listening ? String(localized: "Listening") : String(localized: "Not listening"),
            seat.muted ? String(localized: "Muted") : nil,
        ]
        .compactMap(\.self)
        .joined(separator: " · ")
    }
}

private struct CallChat: View {
    let calls: any CallService
    @Environment(Directory.self) private var directory
    @State private var text = ""
    @State private var sending = false
    @State private var failed = false
    @FocusState private var focused: Bool

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    if calls.messages.isEmpty {
                        ContentUnavailableView("No messages yet", systemImage: "bubble.left.and.bubble.right", description: Text("Messages here stay with the call."))
                            .padding(.top, 40)
                    }
                    ForEach(calls.messages) { message in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 6) {
                                Text(name(of: message))
                                    .font(.subheadline.weight(.semibold))
                                Text(Format.time(message.createdAt))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Text(message.body)
                                .font(.body)
                                .textSelection(.enabled)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .id(message.id)
                    }
                }
                .padding(16)
            }
            .defaultScrollAnchor(.bottom)
            .onChange(of: calls.messages.last?.id) {
                guard let last = calls.messages.last?.id else { return }
                withAnimation { proxy.scrollTo(last, anchor: .bottom) }
            }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 6) {
                if failed {
                    Text("Couldn’t send. Try again.")
                        .font(.caption)
                        .foregroundStyle(Color.ocDestructive)
                }
                HStack(spacing: 8) {
                    TextField("Message everyone", text: $text, axis: .vertical)
                        .lineLimit(1...4)
                        .focused($focused)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .glassEffect(.regular, in: .rect(cornerRadius: 20, style: .continuous))
                        .submitLabel(.send)
                        .onSubmit(send)
                    Button("Send", systemImage: "arrow.up", action: send)
                        .labelStyle(.iconOnly)
                        .font(.body.weight(.semibold))
                        .frame(width: 40, height: 40)
                        .glassEffect(.regular.tint(Color.ocPrimary).interactive(), in: .circle)
                        .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || sending)
                }
            }
            .padding(.horizontal, 12)
            .padding(.bottom, 8)
        }
        .task { await calls.loadMessages() }
    }

    private func name(of message: Message) -> String {
        if let person = calls.call?.participants.first(where: { $0.userId == message.authorId }) { return person.name }
        return directory.member(message.authorId)?.name ?? String(localized: "Someone")
    }

    private func send() {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty, !sending else { return }
        sending = true
        failed = false
        Task {
            defer { sending = false }
            do {
                try await calls.say(body)
                text = ""
            } catch {
                failed = true
            }
        }
    }
}
