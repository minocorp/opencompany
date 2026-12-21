import OpenCompanyKit
import SwiftUI

struct PeoplePicker: View {
    var title: LocalizedStringKey
    var action: LocalizedStringKey
    var excluded: Set<String>
    var limit: Int?
    var done: ([String]) async throws -> Void
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: [String] = []
    @State private var query = ""
    @State private var working = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                if !chosen.isEmpty {
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            ForEach(chosen, id: \.self) { id in
                                Button {
                                    toggle(id)
                                } label: {
                                    HStack(spacing: 6) {
                                        Avatar(member: directory.member(id), userId: id, size: 22)
                                        Text(directory.name(id)).font(.subheadline.weight(.medium))
                                        Image(systemName: "xmark").font(.caption2.weight(.bold)).foregroundStyle(Color.ocMutedForeground)
                                    }
                                    .padding(.leading, 4)
                                    .padding(.trailing, 10)
                                    .frame(height: 32)
                                    .background(Color.ocMuted, in: .capsule)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Remove \(directory.name(id))")
                            }
                        }
                    }
                    .scrollIndicators(.hidden)
                    .listRowBackground(Color.ocBackground)
                    .listRowSeparator(.hidden)
                }
                ForEach(people) { member in
                    let selected = chosen.contains(member.userId)
                    Button {
                        toggle(member.userId)
                    } label: {
                        HStack(spacing: 12) {
                            Avatar(member: member, userId: member.userId, size: 36, online: session.online.contains(member.userId))
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(member.name).foregroundStyle(Color.ocForeground)
                                    if member.kind == .bot {
                                        Text("BOT")
                                            .font(.caption2.weight(.bold))
                                            .foregroundStyle(Color.ocMutedForeground)
                                            .padding(.horizontal, 4)
                                            .background(Color.ocMuted, in: .rect(cornerRadius: 4))
                                    }
                                }
                                if let status = member.status, !status.text.isEmpty {
                                    Text([status.emoji, status.text].compactMap { $0 }.joined(separator: " "))
                                        .font(.footnote)
                                        .foregroundStyle(Color.ocMutedForeground)
                                        .lineLimit(1)
                                }
                            }
                            Spacer()
                            Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                                .font(.title3)
                                .foregroundStyle(selected ? Color.ocInfo : Color.ocBorder)
                        }
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .disabled(!selected && isFull)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .listRowBackground(Color.ocBackground)
                    .listRowSeparator(.hidden)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Color.ocBackground)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search people")
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if working {
                        ProgressView()
                    } else {
                        Button(action, action: confirm).disabled(chosen.isEmpty)
                    }
                }
            }
            .safeAreaInset(edge: .bottom) {
                if let limit, isFull {
                    Text("You can choose up to \(limit) people")
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                        .padding(.bottom, 8)
                }
            }
            .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
                Button("OK", role: .cancel) {}
            }
        }
    }

    private var people: [Member] {
        directory.people.filter { member in
            !excluded.contains(member.userId) && member.userId != session.meId
                && (query.isEmpty || member.name.localizedCaseInsensitiveContains(query) || member.handle.localizedCaseInsensitiveContains(query))
        }
    }

    private var isFull: Bool {
        limit.map { chosen.count >= $0 } ?? false
    }

    private func toggle(_ id: String) {
        if let index = chosen.firstIndex(of: id) {
            chosen.remove(at: index)
        } else if !isFull {
            chosen.append(id)
        }
    }

    private func confirm() {
        working = true
        Task {
            defer { working = false }
            do {
                try await done(chosen)
                dismiss()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

struct NewMessageView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(Router.self) private var router

    var body: some View {
        PeoplePicker(title: "New message", action: "Message", excluded: [], limit: 8) { ids in
            let channel = try await session.openDirect(with: ids)
            router.open(.channel(channel.id))
        }
    }
}
