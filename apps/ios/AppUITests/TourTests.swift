import XCTest

@MainActor
final class TourTests: XCTestCase {
    private let app = XCUIApplication()
    private var environment: [String: String] { ProcessInfo.processInfo.environment }
    private var shot = 0
    private var language: String? { environment["OPENCOMPANY_LANGUAGE"].flatMap { $0.isEmpty ? nil : $0 } }

    private lazy var strings: Bundle = {
        let bundle = Bundle(for: TourTests.self)
        return language.flatMap { bundle.path(forResource: $0, ofType: "lproj") }.flatMap(Bundle.init(path:)) ?? bundle
    }()

    override func setUp() async throws {
        continueAfterFailure = false
        guard environment["OPENCOMPANY_SERVER"] != nil else {
            throw XCTSkip("Set OPENCOMPANY_SERVER, OPENCOMPANY_EMAIL and OPENCOMPANY_PASSWORD to run against a server.")
        }
    }

    func testTour() throws {
        if let language {
            app.launchArguments += ["-AppleLanguages", "(\(language))", "-AppleLocale", language]
        }
        app.launch()
        try signInIfNeeded()
        XCTAssertTrue(app.staticTexts["engineering"].waitForExistence(timeout: 20))
        allowNotifications()
        _ = app.staticTexts[t("Calls")].waitForExistence(timeout: 10)
        snap("home")
        if app.tabBars.firstMatch.exists {
            compactTour()
        } else {
            regularTour()
        }
    }

    private func compactTour() {
        open("engineering")
        openThreadFromMenu()
        back()
        botsAndAttachments()
        channelInfo()
        back()

        open("design")
        gallery()
        call()
        back()

        open("Sara Lee")
        snap("direct")
        back()

        open("Mobile app plan")
        snap("page")
        editPage()
        back()

        open(t("Calls"))
        snap("calls")
        back()

        open(t("Projects"))
        snap("projects")
        open("Mobile app")
        snap("project")
        back()
        back()

        cycles()
        back()

        settingsAndComposer()
        newChannelAndBrowse()

        tab("Inbox")
        snap("inbox")

        tab("My issues")
        snap("my-issues")
        open("Push notifications through the relay")
        snap("issue")
        back()
        app.buttons[t("New issue")].tap()
        snap("new-issue")
        app.buttons[t("Cancel")].tap()

        tab("Search")
        search("relay")
    }

    private func regularTour() {
        XCUIDevice.shared.orientation = .landscapeLeft
        open("engineering")
        openThreadFromMenu()
        botsAndAttachments()

        open("design")
        gallery()

        open("Sara Lee")
        snap("direct")

        open("Mobile app plan")
        snap("page")

        open(t("Projects"))
        snap("projects")
        open("Mobile app")
        snap("project")

        settingsAndComposer()

        open(t("Inbox"))
        snap("inbox")

        open(t("My issues"))
        snap("my-issues")
        open("Push notifications through the relay")
        snap("issue")

        open(t("Search"))
        search("relay")

        XCUIDevice.shared.orientation = .portrait
        open("engineering")
        openThreadFromMenu()
    }

    private func openThreadFromMenu() {
        let message = app.buttons.matching(NSPredicate(format: "label CONTAINS 'review the push relay'")).firstMatch
        for _ in 0..<4 where !(message.exists && message.isHittable) {
            app.swipeDown()
        }
        snap("channel")
        if message.exists {
            message.press(forDuration: 1)
        } else {
            let next = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Mina Choi,'")).firstMatch
            XCTAssertTrue(next.waitForExistence(timeout: 10))
            next.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: -70)).press(forDuration: 1)
        }
        let reply = app.buttons[t("Reply in thread")]
        XCTAssertTrue(reply.waitForExistence(timeout: 5))
        snap("message-menu")
        reply.tap()
        XCTAssertTrue(app.staticTexts[String.localizedStringWithFormat(t("%lld replies"), 3)].waitForExistence(timeout: 5))
        snap("thread")
    }

    private func botsAndAttachments() {
        let card = app.staticTexts["Build 0.2.0 (14) is ready"].firstMatch
        for _ in 0..<6 where !(card.exists && card.isHittable && card.frame.maxY < app.frame.height * 0.6) {
            app.swipeUp()
        }
        XCTAssertTrue(card.waitForExistence(timeout: 10))
        snap("bot-card")
        app.swipeUp()
        snap("bot-form")
        app.swipeDown()
        app.swipeDown()
        snap("attachments")
    }

    private func channelInfo() {
        let title = app.navigationBars.buttons.matching(NSPredicate(format: "label CONTAINS 'engineering'")).firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        title.tap()
        XCTAssertTrue(app.navigationBars[t("Channel")].waitForExistence(timeout: 5))
        snap("channel-info")
        app.buttons[t("Done")].tap()
    }

    private func gallery() {
        let photo = app.buttons["Inbox mock 1.jpg"].firstMatch
        for _ in 0..<4 where !(photo.exists && photo.isHittable) {
            app.swipeDown()
        }
        XCTAssertTrue(photo.waitForExistence(timeout: 10))
        snap("gallery")
        photo.tap()
        let close = app.buttons[t("Close")]
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        snap("viewer")
        close.tap()
    }

    private func call() {
        let join = app.buttons[t("Join call")].firstMatch
        let button = join.waitForExistence(timeout: 3) ? join : app.buttons[t("Start a call")].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        button.tap()
        allowSystemPrompt()
        let minimize = app.buttons[t("Minimize")]
        XCTAssertTrue(minimize.waitForExistence(timeout: 15))
        sleep(3)
        snap("call-stage")
        app.buttons[t("More")].firstMatch.tap()
        app.buttons[t("People and bots")].tap()
        XCTAssertTrue(app.buttons[t("Done")].waitForExistence(timeout: 5))
        snap("call-people")
        app.buttons[t("Done")].tap()
        minimize.tap()
        snap("call-banner")
        app.buttons[t("Leave call")].firstMatch.tap()
    }

    private func editPage() {
        let edit = app.buttons[t("Edit")]
        guard edit.waitForExistence(timeout: 5) else { return }
        edit.tap()
        XCTAssertTrue(app.buttons[t("Done")].waitForExistence(timeout: 10))
        sleep(3)
        snap("page-editor")
        app.buttons[t("Done")].tap()
    }

    private func cycles() {
        open(app.buttons.matching(NSPredicate(format: "label == 'Acme'")).element(boundBy: 0), named: "Acme")
        let segment = app.buttons[t("Cycles")]
        XCTAssertTrue(segment.waitForExistence(timeout: 5))
        segment.tap()
        snap("cycles")
        open(String(format: t("Cycle %lld"), 1))
        snap("cycle")
        back()
    }

    private func settingsAndComposer() {
        app.buttons[t("Settings")].firstMatch.tap()
        snap("settings")
        app.buttons[t("Done")].tap()

        app.buttons[t("New")].firstMatch.tap()
        app.buttons[t("New message")].tap()
        snap("new-message")
        app.buttons[t("Cancel")].tap()
    }

    private func newChannelAndBrowse() {
        app.buttons[t("New")].firstMatch.tap()
        app.buttons[t("New channel")].tap()
        snap("new-channel")
        app.buttons[t("Cancel")].tap()

        open(app.buttons[t("See all")].firstMatch, named: "See all")
        snap("browse-channels")
        back()
    }

    private func tab(_ key: String) {
        let button = app.tabBars.buttons[t(key)]
        if !button.waitForExistence(timeout: 2) { app.swipeDown(velocity: .fast) }
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        button.tap()
    }

    private func search(_ text: String) {
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeText(text)
        snap("search")
    }

    private func t(_ key: String) -> String {
        strings.localizedString(forKey: key, value: key, table: nil)
    }

    private func open(_ title: String) {
        open(app.staticTexts[title].firstMatch, named: title)
    }

    private func open(_ element: XCUIElement, named name: String) {
        for _ in 0..<3 where !(element.exists && element.isHittable) {
            app.swipeDown()
        }
        for _ in 0..<4 where !(element.exists && element.isHittable) {
            app.swipeUp()
        }
        XCTAssertTrue(element.waitForExistence(timeout: 5), "\(name) is missing")
        element.tap()
    }

    private func back() {
        let button = app.navigationBars.buttons["BackButton"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        button.tap()
    }

    private func allowNotifications() {
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"].firstMatch
        if allow.waitForExistence(timeout: 3) { allow.tap() }
    }

    private func allowSystemPrompt() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Allow", "OK"] where springboard.buttons[label].firstMatch.waitForExistence(timeout: 3) {
            springboard.buttons[label].firstMatch.tap()
        }
    }

    private func signInIfNeeded() throws {
        let server = app.textFields["acme.example.com"]
        guard server.waitForExistence(timeout: 4) else { return }
        snap("onboarding")
        server.tap()
        server.typeText(try XCTUnwrap(environment["OPENCOMPANY_SERVER"]) + "\n")
        let browser = XCUIApplication(bundleIdentifier: "com.apple.SafariViewService")
        let email = browser.textFields.firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 20))
        sleep(1)
        email.tap()
        let address = try XCTUnwrap(environment["OPENCOMPANY_EMAIL"])
        let password = try XCTUnwrap(environment["OPENCOMPANY_PASSWORD"])
        email.typeText("\(address)\t\(password)\n")
    }

    private func snap(_ name: String) {
        sleep(2)
        shot += 1
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = String(format: "%02d-%@", shot, name)
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
