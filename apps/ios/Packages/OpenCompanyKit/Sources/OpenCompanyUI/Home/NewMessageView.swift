import OpenCompanyKit
import SwiftUI

struct NewMessageView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var opening: String?
    @State private var error: String?

    var body: some View {
        let people = directory.people.filter { member in
            member.userId != session.meId && (text.isEmpty || member.name.localizedCaseInsensitiveContains(text) || member.handle.localizedCaseInsensitiveContains(text))
        }
        NavigationStack {
            List(people) { member in
                Button {
                    open(member)
                } label: {
                    HStack(spacing: 12) {
                        Avatar(member: member, userId: member.userId, size: 36, online: session.online.contains(member.userId))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(member.name).foregroundStyle(Color.ocForeground)
                            if let status = member.status, !status.text.isEmpty {
                                Text([status.emoji, status.text].compactMap { $0 }.joined(separator: " "))
                                    .font(.footnote)
                                    .foregroundStyle(Color.ocMutedForeground)
                            }
                        }
                        Spacer()
                        if opening == member.userId { ProgressView() }
                    }
                }
                .disabled(opening != nil)
                .listRowBackground(Color.ocBackground)
                .listRowSeparator(.hidden)
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Color.ocBackground)
            .searchable(text: $text, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search people")
            .navigationTitle("New message")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
            }
            .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
                Button("OK", role: .cancel) {}
            }
        }
    }

    private func open(_ member: Member) {
        opening = member.userId
        Task {
            defer { opening = nil }
            do {
                let channel = try await session.openDirect(with: [member.userId])
                dismiss()
                router.open(.channel(channel.id))
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
