import OpenCompanyKit
import SwiftUI
import UIKit
import UserNotifications

public enum Appearance: String, CaseIterable, Identifiable, Sendable {
    case system, light, dark

    public var id: Self { self }

    var label: String {
        switch self {
        case .system: "System"
        case .light: "Light"
        case .dark: "Dark"
        }
    }

    var scheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}

@MainActor
@Observable
public final class AppModel {
    public private(set) var accounts: [Account]
    public private(set) var session: AccountSession?
    public var addingAccount = false
    var appearance: Appearance {
        didSet { UserDefaults.standard.set(appearance.rawValue, forKey: "appearance") }
    }
    var pendingInvitation: String?
    var pendingLink: DeepLink?
    var notice: String?
    let router = Router()

    @ObservationIgnored private let accountStore: AccountStore
    @ObservationIgnored private let push: PushRegistration
    @ObservationIgnored private var deviceToken: Data?
    @ObservationIgnored private var directories: [String: Directory] = [:]
    @ObservationIgnored private var loaders: [String: ImageLoader] = [:]

    public init(accountStore: AccountStore = .shared, push: PushRegistration = PushRegistration()) {
        self.accountStore = accountStore
        self.push = push
        accounts = accountStore.accounts()
        appearance = Appearance(rawValue: UserDefaults.standard.string(forKey: "appearance") ?? "") ?? .system
        let active = UserDefaults.standard.string(forKey: "account")
        if let account = accounts.first(where: { $0.id == active }) ?? accounts.first {
            activate(account)
        }
    }

    public var badge: Int {
        session?.badge ?? 0
    }

    func directory(for workspace: WorkspaceSession) -> Directory {
        if let directory = directories[workspace.id] { return directory }
        let directory = Directory(session: workspace)
        directories[workspace.id] = directory
        return directory
    }

    func imageLoader(for session: AccountSession) -> ImageLoader {
        if let loader = loaders[session.id] { return loader }
        let loader = ImageLoader(client: session.client)
        loaders[session.id] = loader
        return loader
    }

    func signedIn(_ account: Account, token: String) async {
        do {
            try accountStore.setToken(token, for: account)
        } catch {
            notice = "Couldn’t save your sign-in on this device."
            return
        }
        var account = account
        if let existing = accounts.firstIndex(where: { $0.id == account.id }) {
            account.workspaceId = accounts[existing].workspaceId
            accounts[existing] = account
        } else {
            accounts.append(account)
        }
        accountStore.save(accounts)
        addingAccount = false
        activate(account)
        if let invitation = pendingInvitation {
            pendingInvitation = nil
            await accept(invitation)
        }
        await requestNotifications()
    }

    func accept(_ invitation: String) async {
        guard let session else {
            pendingInvitation = invitation
            return
        }
        do {
            try await session.accept(invitation: invitation)
            router.reset()
        } catch {
            notice = error.localizedDescription
        }
    }

    func switchTo(_ account: Account) {
        guard account.id != session?.id else { return }
        activate(account)
    }

    func signOut() async {
        guard let session else { return }
        await session.signOut(push: push)
        forget(session.account)
    }

    func select(workspace id: String) {
        guard let session, session.workspace?.id != id else { return }
        session.select(id)
        router.reset()
    }

    public func setActive(_ active: Bool) {
        guard let session else { return }
        if active {
            session.resume()
            Task { try? await session.refresh() }
        } else {
            session.pause()
        }
        UNUserNotificationCenter.current().setBadgeCount(badge)
        AppGroup.defaults.set(badge, forKey: "badge")
    }

    public func didRegister(deviceToken: Data) {
        self.deviceToken = deviceToken
        for account in accounts {
            guard let token = accountStore.token(for: account) else { continue }
            let client = account.id == session?.id ? session!.client : APIClient(server: account.server, token: token)
            let push = push
            Task { try? await push.register(account, client: client, deviceToken: deviceToken) }
        }
    }

    public func open(_ url: URL) {
        if url.scheme == SignIn.callbackScheme { return }
        if let address = ServerAddress(url.absoluteString), let invitation = address.invitation {
            if let session, session.account.server == address.url {
                Task { await accept(invitation) }
            } else {
                pendingInvitation = invitation
                if session != nil { addingAccount = true }
            }
            return
        }
        guard let link = DeepLink(path: url) else { return }
        follow(link, server: url.host() == nil ? nil : url)
    }

    public func openNotification(_ link: URL?, account accountId: String?) {
        if let accountId, let account = accounts.first(where: { $0.id == accountId }) {
            switchTo(account)
        }
        guard let link, let parsed = DeepLink(path: link) else { return }
        follow(parsed, server: nil)
    }

    func follow(_ link: DeepLink, server: URL?) {
        if let invitation = link.invitation {
            Task { await accept(invitation) }
            return
        }
        guard let session, let route = link.route else { return }
        if let slug = link.slug, let workspace = session.workspace(slug: slug) {
            if session.workspace?.id != workspace.id { select(workspace: workspace.id) }
            router.show(route)
        } else if session.loaded {
            router.show(route)
        } else {
            pendingLink = link
        }
    }

    func resolvePendingLink() {
        guard let link = pendingLink, session?.loaded == true else { return }
        pendingLink = nil
        follow(link, server: nil)
    }

    private func activate(_ account: Account) {
        guard let token = accountStore.token(for: account) else {
            forget(account)
            return
        }
        session?.pause()
        do {
            let session = try AccountSession(account: account, token: token)
            session.onSignedOut = { [weak self, weak session] in
                guard let self, let session else { return }
                self.forget(session.account)
                self.notice = "You were signed out of \(session.account.serverName)."
            }
            directories = [:]
            router.reset()
            self.session = session
            UserDefaults.standard.set(account.id, forKey: "account")
            Task {
                await session.start()
                resolvePendingLink()
            }
            if let deviceToken {
                let push = push
                Task { try? await push.register(account, client: session.client, deviceToken: deviceToken) }
            }
        } catch {
            notice = "Couldn’t open the saved data for \(account.serverName)."
        }
    }

    private func forget(_ account: Account) {
        if session?.id == account.id {
            session?.pause()
            session = nil
            directories = [:]
            router.reset()
        }
        loaders[account.id] = nil
        accountStore.forget(account)
        accounts.removeAll { $0.id == account.id }
        accountStore.save(accounts)
        if session == nil, let next = accounts.first { activate(next) }
    }

    private func requestNotifications() async {
        let center = UNUserNotificationCenter.current()
        let granted = (try? await center.requestAuthorization(options: [.alert, .badge, .sound])) ?? false
        if granted { UIApplication.shared.registerForRemoteNotifications() }
    }

    public func registerIfAuthorized() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
            UIApplication.shared.registerForRemoteNotifications()
        }
    }
}
