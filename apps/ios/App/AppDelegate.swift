import OpenCompanyCalls
import OpenCompanyKit
import OpenCompanyUI
import UIKit
import UserNotifications

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    let model = AppModel()

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        NotificationAction.register()
        CallManager.shared.activate(model)
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        model.didRegister(deviceToken: deviceToken)
    }

    func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String, completionHandler: @escaping () -> Void) {
        nonisolated(unsafe) let completion = completionHandler
        model.handleUploadEvents(for: identifier) { completion() }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let target = PushTarget(userInfo: info)
        switch NotificationAction(rawValue: response.actionIdentifier) {
        case .reply:
            guard let target, let text = (response as? UNTextInputNotificationResponse)?.userText else { return }
            await model.reply(text, to: target)
        case .read:
            guard let target else { return }
            await model.markRead(target)
        case nil:
            await model.openNotification(target?.link, account: target?.accountId)
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}
