import Intents
import OpenCompanyKit
import UserNotifications

final class NotificationService: UNNotificationServiceExtension, @unchecked Sendable {
    private let lock = NSLock()
    private var handler: ((UNNotificationContent) -> Void)?
    private var fallback: UNNotificationContent?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        guard let content = request.content.mutableCopy() as? UNMutableNotificationContent,
              let ciphertext = content.userInfo["m"] as? String,
              let push = ReceivedPush.open(ciphertext, accounts: AccountStore.shared.accounts())
        else {
            contentHandler(request.content)
            return
        }
        let presentation = PushPresentation(push.message)
        content.title = presentation.title
        content.subtitle = presentation.subtitle
        content.body = presentation.body
        content.threadIdentifier = [push.account.id, presentation.thread].compactMap(\.self).joined(separator: ":")
        if let category = presentation.category { content.categoryIdentifier = category.rawValue }
        content.userInfo = PushTarget(push).userInfo
        content.badge = NSNumber(value: Self.badge(push.message.badge))
        let backup = content.copy() as? UNNotificationContent ?? request.content
        lock.withLock {
            handler = contentHandler
            fallback = backup
        }
        guard let sender = presentation.sender, let senderId = sender.id, presentation.category == .message else {
            finish(content)
            return
        }
        let account = push.account
        let workspaceId = push.message.event?.workspaceId
        nonisolated(unsafe) let message = content
        Task {
            let image = await Self.avatar(of: senderId, account: account, workspaceId: workspaceId)
            finish(Self.conversation(message, presentation: presentation, sender: sender, image: image, me: account))
        }
    }

    override func serviceExtensionTimeWillExpire() {
        let pending = lock.withLock { () -> (((UNNotificationContent) -> Void)?, UNNotificationContent?) in
            defer {
                handler = nil
                fallback = nil
            }
            return (handler, fallback)
        }
        if let deliver = pending.0, let content = pending.1 { deliver(content) }
    }

    private func finish(_ content: UNNotificationContent) {
        let deliver = lock.withLock { () -> ((UNNotificationContent) -> Void)? in
            defer {
                handler = nil
                fallback = nil
            }
            return handler
        }
        deliver?(content)
    }

    private static func badge(_ count: Int?) -> Int {
        let badge = count ?? AppGroup.defaults.integer(forKey: "badge") + 1
        AppGroup.defaults.set(badge, forKey: "badge")
        return badge
    }

    private static func conversation(
        _ content: UNMutableNotificationContent,
        presentation: PushPresentation,
        sender: PushPerson,
        image: Data?,
        me: Account
    ) -> UNNotificationContent {
        let person = INPerson(
            personHandle: INPersonHandle(value: sender.id, type: .unknown),
            nameComponents: nil,
            displayName: sender.name,
            image: image.map { INImage(imageData: $0) },
            contactIdentifier: nil,
            customIdentifier: sender.id
        )
        let recipients = presentation.group.map { _ in
            [
                INPerson(
                    personHandle: INPersonHandle(value: me.userId, type: .unknown),
                    nameComponents: nil,
                    displayName: me.name,
                    image: nil,
                    contactIdentifier: nil,
                    customIdentifier: me.userId,
                    isMe: true
                ),
                person,
            ]
        }
        let intent = INSendMessageIntent(
            recipients: recipients,
            outgoingMessageType: .outgoingMessageText,
            content: presentation.body,
            speakableGroupName: presentation.group.map { INSpeakableString(spokenPhrase: $0) },
            conversationIdentifier: content.threadIdentifier,
            serviceName: nil,
            sender: person,
            attachments: nil
        )
        let interaction = INInteraction(intent: intent, response: nil)
        interaction.direction = .incoming
        interaction.donate(completion: nil)
        return (try? content.updating(from: intent)) ?? content
    }

    private static func avatar(of userId: String, account: Account, workspaceId: String?) async -> Data? {
        guard let workspaceId,
              let avatarId = Handoff(accountId: account.id).workspace(workspaceId)?.person(userId)?.avatarId
        else { return nil }
        let cache = AppGroup.container.appending(path: "Avatars/\(userId)-\(avatarId)")
        if let data = try? Data(contentsOf: cache) { return data }
        guard let token = AccountStore.shared.token(for: account) else { return nil }
        let client = APIClient(server: account.server, token: token)
        let request = client.authorized(URLRequest(url: client.url("avatars/\(userId)/\(avatarId)")))
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200
        else { return nil }
        try? FileManager.default.createDirectory(at: cache.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: cache, options: .atomic)
        return data
    }
}
