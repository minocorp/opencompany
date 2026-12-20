import OpenCompanyKit
import UserNotifications

final class NotificationService: UNNotificationServiceExtension {
    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        guard let content = request.content.mutableCopy() as? UNMutableNotificationContent else {
            contentHandler(request.content)
            return
        }
        guard let ciphertext = content.userInfo["m"] as? String,
              let push = ReceivedPush.open(ciphertext, accounts: AccountStore.shared.accounts())
        else {
            contentHandler(content)
            return
        }
        content.title = push.message.title
        content.body = push.message.body
        if let tag = push.message.tag { content.threadIdentifier = tag }
        var info: [AnyHashable: Any] = ["account": push.account.id]
        if let link = push.link { info["url"] = link.absoluteString }
        content.userInfo = info
        let badge = AppGroup.defaults.integer(forKey: "badge") + 1
        AppGroup.defaults.set(badge, forKey: "badge")
        content.badge = NSNumber(value: badge)
        contentHandler(content)
    }
}
