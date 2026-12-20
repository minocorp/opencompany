import OpenCompanyUI
import SwiftUI

@main
struct OpenCompanyApp: App {
    @UIApplicationDelegateAdaptor private var delegate: AppDelegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(delegate.model)
                .onOpenURL { delegate.model.open($0) }
                .task { await delegate.model.registerIfAuthorized() }
        }
        .onChange(of: phase) {
            delegate.model.setActive(phase == .active)
        }
    }
}
