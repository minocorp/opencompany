import OpenCompanyKit
import SwiftUI

struct ChannelInfoView: View {
    var channelId: String
    @Environment(WorkspaceSession.self) private var session
    @Environment(AccountSession.self) private var account
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var members: [ChannelMember]?
    @State private var editingName = false
    @State private var editingTopic = false
    @State private var draft = ""
    @State private var adding = false
    @State private var confirmLeave = false
    @State private var confirmArchive = false
    @State private var error: String?

    private var channel: Channel? { directory.channel(channelId) }

    var body: some View {
        NavigationStack {
            Group {
                if let channel {
                    List {
                        header(channel)
                        if channel.kind == .direct {
                            directSections(channel)
                        } else {
                            channelSections(channel)
                        }
                    }
                } else {
                    ContentUnavailableView("Channel not found", systemImage: "number")
                }
            }
            .navigationTitle(channel?.kind == .direct ? "Conversation" : "Channel")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .alert("Rename channel", isPresented: $editingName) {
                TextField("Name", text: $draft)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button("Cancel", role: .cancel) {}
                Button("Save") { save { channel in try await session.rename(channel, to: NewChannel.normalize(draft)) } }
                    .disabled(!NewChannel.isValid(NewChannel.normalize(draft)))
            }
            .alert("Topic", isPresented: $editingTopic) {
                TextField("What it’s about", text: $draft)
                Button("Cancel", role: .cancel) {}
                Button("Save") { save { channel in try await session.setTopic(channel, to: draft.trimmingCharacters(in: .whitespacesAndNewlines)) } }
            }
            .confirmationDialog("Leave this channel?", isPresented: $confirmLeave, titleVisibility: .visible) {
                Button("Leave", role: .destructive) { close { channel in try await session.leave(channel) } }
            } message: {
                Text(channel?.kind == .private ? "You’ll need someone to add you again." : "You can join again at any time.")
            }
            .confirmationDialog("Archive this channel?", isPresented: $confirmArchive, titleVisibility: .visible) {
                Button("Archive", role: .destructive) { close { channel in try await session.archive(channel) } }
            } message: {
                Text("No one can post in it anymore. Messages stay readable on the web.")
            }
            .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
                Button("OK", role: .cancel) {}
            }
            .sheet(isPresented: $adding) {
                PeoplePicker(title: "Add people", action: "Add", excluded: Set(members?.map(\.userId) ?? []), limit: nil) { ids in
                    try await session.add(ids, to: channelId)
                    await loadMembers()
                }
            }
            .task(id: session.generation) { await loadMembers() }
        }
    }

    private func header(_ channel: Channel) -> some View {
        Section {
            VStack(spacing: 8) {
                if channel.kind == .direct {
                    ChannelIcon(channel: channel, size: 72)
                } else {
                    Image(systemName: channel.kind == .private ? "lock" : "number")
                        .font(.system(size: 28, weight: .semibold))
                        .foregroundStyle(Color.ocMutedForeground)
                        .frame(width: 72, height: 72)
                        .background(Color.ocMuted, in: .rect(cornerRadius: 20, style: .continuous))
                }
                Text(channel.kind == .direct ? directory.title(of: channel) : "#\(channel.name ?? "")")
                    .font(.title2.bold())
                    .multilineTextAlignment(.center)
                if let line = subtitle(channel) {
                    Text(line)
                        .font(.subheadline)
                        .foregroundStyle(Color.ocMutedForeground)
                        .multilineTextAlignment(.center)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .listRowBackground(Color.clear)
        }
    }

    @ViewBuilder
    private func channelSections(_ channel: Channel) -> some View {
        if channel.joined, !channel.isArchived {
            Section {
                Button {
                    draft = channel.name ?? ""
                    editingName = true
                } label: {
                    LabeledContent("Name", value: channel.name ?? "")
                }
                .disabled(!canManage(channel))
                Button {
                    draft = channel.topic
                    editingTopic = true
                } label: {
                    LabeledContent("Topic", value: channel.topic.isEmpty ? String(localized: "Add a topic") : channel.topic)
                        .lineLimit(2)
                }
            }
            .tint(Color.ocForeground)
        }
        if channel.joined {
            muteSection(channel)
        }
        Section {
            if let members {
                ForEach(members) { member in
                    MemberRow(userId: member.userId, name: member.name, kind: member.kind)
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
            if channel.joined, !channel.isArchived {
                Button("Add people", systemImage: "person.badge.plus") { adding = true }
            }
        } header: {
            if let members { Text("\(members.count) members") } else { Text("Members") }
        }
        if channel.joined {
            Section {
                Button("Leave channel", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) { confirmLeave = true }
                if canManage(channel), !channel.isArchived {
                    Button("Archive channel", systemImage: "archivebox", role: .destructive) { confirmArchive = true }
                }
            }
        }
    }

    @ViewBuilder
    private func directSections(_ channel: Channel) -> some View {
        muteSection(channel)
        let others = directory.others(in: channel)
        if others.count > 1 {
            Section("\(others.count + 1) people") {
                ForEach([session.meId] + others, id: \.self) { id in
                    MemberRow(userId: id, name: directory.name(id), kind: directory.member(id)?.kind ?? .human)
                }
            }
        }
        Section {
            Toggle(isOn: Binding { !channel.hidden } set: { visible in perform { try await session.setHidden(channel, !visible) } }) {
                Label("Show in Home", systemImage: "list.bullet")
            }
        } footer: {
            Text("Hidden conversations come back when someone sends a new message.")
        }
    }

    private func muteSection(_ channel: Channel) -> some View {
        Section {
            Toggle(isOn: Binding { channel.muted } set: { muted in perform { try await session.setMuted(channel, muted) } }) {
                Label("Mute", systemImage: "bell.slash")
            }
        } footer: {
            Text("You still get notified when someone mentions you.")
        }
    }

    private func subtitle(_ channel: Channel) -> String? {
        if channel.kind == .direct {
            let others = directory.others(in: channel)
            guard others.count == 1, let id = others.first else { return nil }
            if let status = directory.member(id)?.status, !status.text.isEmpty {
                return [status.emoji, status.text].compactMap { $0 }.joined(separator: " ")
            }
            return session.online.contains(id) ? String(localized: "Active now") : nil
        }
        if channel.isArchived { return String(localized: "Archived") }
        return channel.topic.isEmpty ? nil : channel.topic
    }

    private func canManage(_ channel: Channel) -> Bool {
        let role = account.workspaces.value.first { $0.id == session.id }?.role
        return channel.createdBy == session.meId || role == .owner || role == .admin
    }

    private func loadMembers() async {
        guard let channel, channel.kind != .direct else { return }
        members = try? await session.members(of: channel.id)
    }

    private func perform(_ work: @escaping () async throws -> Void) {
        Task {
            do {
                try await work()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func save(_ work: @escaping (Channel) async throws -> Void) {
        guard let channel else { return }
        perform { try await work(channel) }
    }

    private func close(_ work: @escaping (Channel) async throws -> Void) {
        guard let channel else { return }
        Task {
            do {
                try await work(channel)
                dismiss()
                router.pop()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

private struct MemberRow: View {
    var userId: String
    var name: String
    var kind: MemberKind
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory

    var body: some View {
        HStack(spacing: 12) {
            Avatar(member: directory.member(userId), userId: userId, size: 32, online: session.online.contains(userId))
            Text(name)
            if kind == .bot {
                Text("BOT")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(Color.ocMutedForeground)
                    .padding(.horizontal, 4)
                    .background(Color.ocMuted, in: .rect(cornerRadius: 4))
            }
            if userId == session.meId {
                Text("you").font(.subheadline).foregroundStyle(Color.ocMutedForeground)
            }
        }
    }
}
