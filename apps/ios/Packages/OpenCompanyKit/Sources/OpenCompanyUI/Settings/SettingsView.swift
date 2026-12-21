import OpenCompanyKit
import SwiftUI
import UIKit
import UserNotifications

struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(AccountSession.self) private var account
    @Environment(WorkspaceSession.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var notifications: UNAuthorizationStatus?
    @State private var invite: URL?
    @State private var inviting = false
    @State private var confirmSignOut = false
    @State private var error: String?

    private var workspace: Workspace? {
        account.workspaces.value.first { $0.id == session.id }
    }

    var body: some View {
        @Bindable var app = app
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 14) {
                        Avatar(
                            seed: account.account.userId,
                            path: account.me.value?.avatarId.map { "avatars/\(account.account.userId)/\($0)" },
                            size: 60,
                            online: true
                        )
                        VStack(alignment: .leading, spacing: 2) {
                            Text(account.me.value?.name ?? account.account.name).font(.title3.weight(.semibold))
                            if let email = account.me.value?.email ?? account.account.email {
                                Text(email).font(.subheadline).foregroundStyle(Color.ocMutedForeground)
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
                Section("Account") {
                    Button {
                        openWeb("settings/profile")
                    } label: {
                        SettingsRow(title: String(localized: "Profile"), symbol: "person.crop.circle", value: String(localized: "Web"))
                    }
                    Button {
                        if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                    } label: {
                        SettingsRow(title: String(localized: "Notifications"), symbol: "bell", value: notificationLabel)
                    }
                    Picker(selection: $app.appearance) {
                        ForEach(Appearance.allCases) { Text($0.label).tag($0) }
                    } label: {
                        Label("Appearance", systemImage: "circle.lefthalf.filled")
                    }
                }
                if let workspace {
                    Section("Workspace") {
                        if account.workspaces.value.count > 1 {
                            Menu {
                                Picker("Workspace", selection: Binding { session.id } set: { app.select(workspace: $0) }) {
                                    ForEach(account.workspaces.value) { Text($0.name).tag($0.id) }
                                }
                            } label: {
                                WorkspaceRow(workspace: workspace, switchable: true)
                            }
                        } else {
                            WorkspaceRow(workspace: workspace, switchable: false)
                        }
                        Button(action: createInvite) {
                            HStack {
                                SettingsRow(title: String(localized: "Invite people"), symbol: "person.badge.plus", value: nil)
                                if inviting { ProgressView() }
                            }
                        }
                        .disabled(inviting)
                        Button {
                            openWeb("settings/members")
                        } label: {
                            SettingsRow(title: String(localized: "Members, bots and API keys"), symbol: "arrow.up.right.square", value: String(localized: "Web"))
                        }
                    }
                }
                Section("Accounts") {
                    ForEach(app.accounts) { other in
                        Button {
                            app.switchTo(other)
                            dismiss()
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(other.name).foregroundStyle(Color.ocForeground)
                                    Text(other.serverName).font(.footnote).foregroundStyle(Color.ocMutedForeground)
                                }
                                Spacer()
                                if other.id == account.id { Image(systemName: "checkmark").foregroundStyle(Color.ocForeground) }
                            }
                        }
                    }
                    Button {
                        dismiss()
                        app.addingAccount = true
                    } label: {
                        SettingsRow(title: String(localized: "Add another account"), symbol: "plus.circle", value: nil)
                    }
                }
                Section {
                    Button(role: .destructive) {
                        confirmSignOut = true
                    } label: {
                        Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                            .foregroundStyle(Color.ocDestructive)
                    }
                } footer: {
                    Text("opencompany \(Self.version) · \(account.account.serverName)")
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", systemImage: "checkmark") { dismiss() }
                }
            }
            .confirmationDialog("Sign out of \(account.account.serverName)?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sign out", role: .destructive) {
                    dismiss()
                    Task { await app.signOut() }
                }
            }
            .sheet(item: $invite) { url in
                ShareSheet(items: [url]).presentationDetents([.medium, .large])
            }
            .alert(error ?? "", isPresented: Binding { error != nil } set: { if !$0 { error = nil } }) {
                Button("OK", role: .cancel) {}
            }
            .task {
                notifications = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
            }
        }
    }

    private var notificationLabel: String {
        switch notifications {
        case .authorized, .provisional, .ephemeral: String(localized: "On")
        case .denied: String(localized: "Off")
        default: ""
        }
    }

    private func openWeb(_ path: String) {
        guard let workspace else { return }
        openURL(account.account.server.appending(path: "\(workspace.slug)/\(path)"))
    }

    private func createInvite() {
        inviting = true
        Task {
            defer { inviting = false }
            do {
                let invitation = try await account.client.send(API.invite(to: session.id))
                invite = account.account.server.appending(path: "invite/\(invitation.token)")
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    static var version: String {
        let info = Bundle.main.infoDictionary
        return "\(info?["CFBundleShortVersionString"] as? String ?? "0") (\(info?["CFBundleVersion"] as? String ?? "0"))"
    }
}

private struct SettingsRow: View {
    var title: String
    var symbol: String
    var value: String?

    var body: some View {
        HStack {
            Label(title, systemImage: symbol).foregroundStyle(Color.ocForeground)
            Spacer()
            if let value {
                Text(value).foregroundStyle(Color.ocMutedForeground)
            }
        }
    }
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}

struct ShareSheet: UIViewControllerRepresentable {
    var items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

private struct WorkspaceRow: View {
    var workspace: Workspace
    var switchable: Bool

    var body: some View {
        HStack(spacing: 12) {
            Avatar(workspace: workspace, size: 24)
            Text(workspace.name).foregroundStyle(Color.ocForeground)
            Spacer()
            if switchable {
                Image(systemName: "chevron.up.chevron.down")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color.ocMutedForeground)
            }
        }
    }
}
