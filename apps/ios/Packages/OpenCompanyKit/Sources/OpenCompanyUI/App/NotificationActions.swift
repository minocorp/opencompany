import OpenCompanyKit
import UserNotifications

public enum NotificationAction: String, Sendable {
    case reply, read

    public static func register() {
        let reply = UNTextInputNotificationAction(
            identifier: Self.reply.rawValue,
            title: String(localized: "Reply"),
            options: [],
            icon: UNNotificationActionIcon(systemImageName: "arrowshape.turn.up.left"),
            textInputButtonTitle: String(localized: "Send"),
            textInputPlaceholder: String(localized: "Message")
        )
        let read = UNNotificationAction(
            identifier: Self.read.rawValue,
            title: String(localized: "Mark as read"),
            options: [],
            icon: UNNotificationActionIcon(systemImageName: "checkmark.message")
        )
        let message = UNNotificationCategory(
            identifier: PushPresentation.Category.message.rawValue,
            actions: [reply, read],
            intentIdentifiers: ["INSendMessageIntent"],
            options: []
        )
        UNUserNotificationCenter.current().setNotificationCategories([message])
    }
}

extension AppModel {
    public func reply(_ text: String, to target: PushTarget) async {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty,
              let channelId = target.channelId,
              let workspaceId = target.workspaceId,
              let account = accounts.first(where: { $0.id == target.accountId }),
              let client = client(for: account)
        else { return }
        let draft = Draft(channelId: channelId, threadId: target.threadId, alsoInChannel: false, body: body)
        do {
            _ = try await client.send(API.send(draft))
            _ = try? await client.send(API.markRead(channelId, through: nil))
        } catch {
            Handoff(accountId: account.id).post(draft, in: workspaceId)
            let content = UNMutableNotificationContent()
            content.title = String(localized: "Reply not sent yet")
            content.body = String(localized: "It will be sent when you open opencompany.")
            content.threadIdentifier = [account.id, target.threadId ?? channelId].joined(separator: ":")
            content.userInfo = target.userInfo
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: draft.id, content: content, trigger: nil))
        }
    }

    public func markRead(_ target: PushTarget) async {
        guard let channelId = target.channelId,
              let account = accounts.first(where: { $0.id == target.accountId }),
              let client = client(for: account)
        else { return }
        _ = try? await client.send(API.markRead(channelId, through: target.messageId))
    }
}
