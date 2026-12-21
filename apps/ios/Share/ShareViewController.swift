import OpenCompanyKit
import SwiftUI
import UIKit

final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(model: ShareModel(context: extensionContext)))
        host.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(host)
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        host.didMove(toParent: self)
    }
}

struct ShareView: View {
    @Bindable var model: ShareModel

    var body: some View {
        NavigationStack {
            List {
                Section {
                    TextField("Add a message", text: $model.text, axis: .vertical)
                        .lineLimit(2...6)
                    if !model.items.isEmpty {
                        ScrollView(.horizontal) {
                            HStack(spacing: 8) {
                                ForEach(model.items) { item in
                                    ShareTile(item: item) { model.remove(item) }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                        .scrollIndicators(.hidden)
                    }
                }
                if let notice = model.notice {
                    Section {
                        Label(notice, systemImage: "exclamationmark.circle")
                            .foregroundStyle(.red)
                    }
                }
                if model.phase == .queued {
                    Section {
                        Label("Couldn’t send right now. It will be sent when you open opencompany.", systemImage: "clock")
                        Button("Done") { model.done() }
                    }
                }
                ForEach(model.workspaces) { workspace in
                    let destinations = model.destinations(in: workspace)
                    if !destinations.isEmpty {
                        Section {
                            ForEach(destinations) { destination in
                                DestinationRow(
                                    title: model.title(of: destination),
                                    kind: destination.conversation.kind,
                                    avatar: model.avatar(of: destination),
                                    selected: model.selection == destination
                                ) {
                                    model.selection = destination
                                }
                            }
                        } header: {
                            Text(model.workspaces.count > 1 ? workspace.name : String(localized: "Send to"))
                        }
                    }
                }
            }
            .searchable(text: $model.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search conversations")
            .disabled(model.phase == .sending || model.phase == .queued)
            .overlay {
                if model.accounts.isEmpty {
                    ContentUnavailableView("Sign in first", systemImage: "person.crop.circle.badge.questionmark", description: Text("Open opencompany and sign in to share here."))
                } else if model.workspaces.isEmpty {
                    ContentUnavailableView("Nothing to share to yet", systemImage: "bubble.left.and.bubble.right", description: Text("Open opencompany once so your conversations show up here."))
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", role: .cancel) { model.cancel() }
                }
                ToolbarItem(placement: .principal) {
                    if model.accounts.count > 1 {
                        Menu {
                            Picker("Account", selection: $model.accountId) {
                                ForEach(model.accounts) { account in
                                    Text("\(account.name) · \(account.serverName)").tag(Optional(account.id))
                                }
                            }
                        } label: {
                            VStack(spacing: 0) {
                                Text("Share").font(.headline)
                                HStack(spacing: 2) {
                                    Text(model.account?.serverName ?? "")
                                    Image(systemName: "chevron.down").imageScale(.small)
                                }
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            }
                        }
                        .accessibilityLabel("Account")
                    } else {
                        Text("Share").font(.headline)
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if model.phase == .sending {
                        ProgressView()
                    } else {
                        Button("Send") { model.send() }
                            .disabled(!model.canSend)
                    }
                }
            }
        }
    }
}

private struct DestinationRow: View {
    let title: String
    let kind: ChannelKind
    let avatar: UIImage?
    let selected: Bool
    let select: () -> Void

    var body: some View {
        Button(action: select) {
            HStack(spacing: 12) {
                Group {
                    if let avatar {
                        Image(uiImage: avatar).resizable().scaledToFill()
                    } else {
                        Image(systemName: symbol)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                            .background(Color(.tertiarySystemFill))
                    }
                }
                .frame(width: 32, height: 32)
                .clipShape(kind == .direct ? AnyShape(Circle()) : AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous)))
                Text(title)
                    .foregroundStyle(.primary)
                    .lineLimit(1)
                Spacer()
                if selected {
                    Image(systemName: "checkmark")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.tint)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var symbol: String {
        switch kind {
        case .direct: "person.fill"
        case .private: "lock.fill"
        default: "number"
        }
    }
}

private struct ShareTile: View {
    let item: ShareModel.Item
    let remove: () -> Void

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Group {
                if let thumbnail = item.thumbnail {
                    Image(uiImage: thumbnail).resizable().scaledToFill()
                } else {
                    VStack(spacing: 4) {
                        Image(systemName: "doc")
                            .font(.title3)
                        Text(item.name)
                            .font(.caption2)
                            .lineLimit(2)
                            .multilineTextAlignment(.center)
                    }
                    .padding(4)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color(.tertiarySystemFill))
                }
            }
            .frame(width: 64, height: 64)
            .clipShape(.rect(cornerRadius: 10, style: .continuous))
            Button("Remove", systemImage: "xmark.circle.fill", action: remove)
                .labelStyle(.iconOnly)
                .symbolRenderingMode(.palette)
                .foregroundStyle(.white, .black.opacity(0.6))
                .padding(3)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(item.name)
    }
}
