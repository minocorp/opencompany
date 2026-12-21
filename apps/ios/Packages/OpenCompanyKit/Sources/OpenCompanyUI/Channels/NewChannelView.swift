import OpenCompanyKit
import SwiftUI

struct NewChannelView: View {
    @Environment(WorkspaceSession.self) private var session
    @Environment(Directory.self) private var directory
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var isPrivate = false
    @State private var topic = ""
    @State private var categoryId: String?
    @State private var people: [String] = []
    @State private var picking = false
    @State private var creating = false
    @State private var error: String?
    @FocusState private var naming: Bool

    private var normalized: String { NewChannel.normalize(name) }
    private var isValid: Bool { NewChannel.isValid(normalized) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 4) {
                        Image(systemName: isPrivate ? "lock" : "number")
                            .font(.body.weight(.semibold))
                            .foregroundStyle(Color.ocMutedForeground)
                            .frame(width: 22)
                        TextField("Name", text: $name)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($naming)
                            .submitLabel(.next)
                    }
                } footer: {
                    if !name.isEmpty, !isValid {
                        Text("Use lowercase letters, numbers, hyphens and underscores.")
                            .foregroundStyle(Color.ocDestructive)
                    } else if !name.isEmpty, normalized != name {
                        Text("It will be called #\(normalized).")
                    }
                }
                Section {
                    Picker("Visibility", selection: $isPrivate) {
                        Text("Public").tag(false)
                        Text("Private").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                } footer: {
                    Text(isPrivate ? "Only people who are added can find and read it." : "Anyone in the workspace can find and join it.")
                }
                Section("Topic") {
                    TextField("What it’s about", text: $topic, axis: .vertical)
                        .lineLimit(1...4)
                }
                if !directory.categories.isEmpty {
                    Section {
                        Picker("Category", selection: $categoryId) {
                            Text("None").tag(String?.none)
                            ForEach(directory.categories) { category in
                                Text(category.name).tag(Optional(category.id))
                            }
                        }
                    }
                }
                Section("People") {
                    ForEach(people, id: \.self) { id in
                        HStack(spacing: 12) {
                            Avatar(member: directory.member(id), userId: id, size: 28)
                            Text(directory.name(id))
                        }
                    }
                    .onDelete { people.remove(atOffsets: $0) }
                    Button("Add people", systemImage: "person.badge.plus") { picking = true }
                }
            }
            .navigationTitle("New channel")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if creating {
                        ProgressView()
                    } else {
                        Button("Create", action: create).disabled(!isValid)
                    }
                }
            }
            .sheet(isPresented: $picking) {
                PeoplePicker(title: "Add people", action: "Add", excluded: Set(people), limit: nil) { ids in
                    people.append(contentsOf: ids)
                }
            }
            .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
                Button("OK", role: .cancel) {}
            }
            .onAppear { naming = true }
        }
    }

    private func create() {
        creating = true
        let channel = NewChannel(
            name: normalized,
            kind: isPrivate ? .private : .public,
            topic: topic.trimmingCharacters(in: .whitespacesAndNewlines),
            categoryId: categoryId
        )
        Task {
            defer { creating = false }
            do {
                let created = try await session.createChannel(channel, adding: people)
                dismiss()
                router.open(.channel(created.id))
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

struct BrowseChannelsView: View {
    @Environment(Directory.self) private var directory
    @State private var query = ""

    var body: some View {
        let channels = directory.channels
            .filter { $0.kind == .public && !$0.isArchived }
            .filter { query.isEmpty || ($0.name ?? "").localizedCaseInsensitiveContains(query) || $0.topic.localizedCaseInsensitiveContains(query) }
            .sorted { ($0.joined ? 1 : 0, $0.name ?? "") < ($1.joined ? 1 : 0, $1.name ?? "") }
        List(channels) { channel in
            NavigationLink(value: Route.channel(channel.id)) {
                HStack(spacing: 12) {
                    RowSymbol("number")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(channel.name ?? "").foregroundStyle(Color.ocForeground)
                        if !channel.topic.isEmpty {
                            Text(channel.topic).font(.footnote).foregroundStyle(Color.ocMutedForeground).lineLimit(1)
                        }
                    }
                    Spacer()
                    if channel.joined {
                        Text("Joined").font(.footnote).foregroundStyle(Color.ocMutedForeground)
                    }
                }
            }
            .listRowBackground(Color.ocBackground)
            .listRowSeparator(.hidden)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Color.ocBackground)
        .overlay {
            if channels.isEmpty {
                ContentUnavailableView(query.isEmpty ? "No public channels" : "No matches", systemImage: "number")
            }
        }
        .searchable(text: $query, prompt: "Search channels")
        .navigationTitle("Channels")
        .navigationBarTitleDisplayMode(.inline)
    }
}
