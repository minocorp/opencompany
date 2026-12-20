import XCTest

@MainActor
final class TourTests: XCTestCase {
    private let app = XCUIApplication()
    private var environment: [String: String] { ProcessInfo.processInfo.environment }
    private var shot = 0

    override func setUp() async throws {
        continueAfterFailure = false
        guard environment["OPENCOMPANY_SERVER"] != nil else {
            throw XCTSkip("Set OPENCOMPANY_SERVER, OPENCOMPANY_EMAIL and OPENCOMPANY_PASSWORD to run against a server.")
        }
    }

    func testTour() throws {
        app.launch()
        try signInIfNeeded()
        XCTAssertTrue(app.staticTexts["engineering"].waitForExistence(timeout: 20))
        allowNotifications()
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
        back()

        open("Sara Lee")
        snap("direct")
        back()

        open("Mobile app plan")
        snap("page")
        back()

        open("Projects")
        snap("projects")
        open("Mobile app")
        snap("project")
        back()
        back()

        settingsAndComposer()

        app.tabBars.buttons["Inbox"].tap()
        snap("inbox")

        app.tabBars.buttons["My issues"].tap()
        snap("my-issues")
        open("Push notifications through the relay")
        snap("issue")
        back()
        app.buttons["New issue"].tap()
        snap("new-issue")
        app.buttons["Cancel"].tap()

        app.tabBars.buttons["Search"].tap()
        search("relay")
    }

    private func regularTour() {
        open("engineering")
        openThreadFromMenu()

        open("Sara Lee")
        snap("direct")

        open("Mobile app plan")
        snap("page")

        open("Projects")
        snap("projects")
        open("Mobile app")
        snap("project")

        settingsAndComposer()

        open("Inbox")
        snap("inbox")

        open("My issues")
        snap("my-issues")
        open("Push notifications through the relay")
        snap("issue")

        open("Search")
        search("relay")
    }

    private func openThreadFromMenu() {
        let message = app.buttons.matching(NSPredicate(format: "label CONTAINS 'review the push relay'")).firstMatch
        XCTAssertTrue(message.waitForExistence(timeout: 10))
        snap("channel")
        message.press(forDuration: 1)
        let reply = app.buttons["Reply in thread"]
        XCTAssertTrue(reply.waitForExistence(timeout: 5))
        snap("message-menu")
        reply.tap()
        XCTAssertTrue(app.staticTexts["3 replies"].waitForExistence(timeout: 5))
        snap("thread")
    }

    private func settingsAndComposer() {
        app.buttons["Settings"].firstMatch.tap()
        snap("settings")
        app.buttons["Done"].tap()

        app.buttons["New"].firstMatch.tap()
        app.buttons["New message"].tap()
        snap("new-message")
        app.buttons["Cancel"].tap()
    }

    private func search(_ text: String) {
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeText(text)
        snap("search")
    }

    private func open(_ title: String) {
        let element = app.staticTexts[title].firstMatch
        for _ in 0..<3 where !(element.exists && element.isHittable) {
            app.swipeDown()
        }
        for _ in 0..<4 where !(element.exists && element.isHittable) {
            app.swipeUp()
        }
        XCTAssertTrue(element.waitForExistence(timeout: 5), "\(title) is missing")
        element.tap()
    }

    private func back() {
        let button = app.navigationBars.buttons["BackButton"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        button.tap()
    }

    private func allowNotifications() {
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 3) { allow.tap() }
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
