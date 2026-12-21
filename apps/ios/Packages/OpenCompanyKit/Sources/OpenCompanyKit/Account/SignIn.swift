import Foundation

public struct SignIn: Sendable {
    public static let callbackScheme = "opencompany"

    public let server: URL
    private let pkce = PKCE()

    public init(server: URL) {
        self.server = server
    }

    public var url: URL {
        server.appending(path: "auth/mobile").appending(queryItems: [URLQueryItem(name: "challenge", value: pkce.challenge)])
    }

    public func finish(with callback: URL) async throws -> (Account, String) {
        let components = URLComponents(url: callback, resolvingAgainstBaseURL: false)
        guard components?.scheme == Self.callbackScheme, components?.host == "auth",
              let code = components?.queryItems?.first(where: { $0.name == "code" })?.value
        else { throw SignInError.unexpectedCallback }
        let session = try await APIClient(server: server).send(API.redeem(code: code, verifier: pkce.verifier))
        return (Account(server: server, user: session.user), session.token)
    }
}

public enum SignInError: Error, Hashable, Sendable, LocalizedError {
    case unexpectedCallback
    case unreachable
    case notOpenCompany
    case outdated

    public var errorDescription: String? {
        switch self {
        case .unexpectedCallback: String(localized: "Signing in didn’t finish. Try again.")
        case .unreachable: String(localized: "Couldn’t reach this server. Check the address and your connection.")
        case .notOpenCompany: String(localized: "This address isn’t an opencompany server.")
        case .outdated: String(localized: "This server needs an update before the app can sign in.")
        }
    }
}

public enum ServerCheck {
    public static func check(_ server: URL) async throws {
        do {
            let options = try await APIClient(server: server).send(API.options)
            guard options.supportsApp else { throw SignInError.outdated }
        } catch let error as SignInError {
            throw error
        } catch is DecodingError, is APIError {
            throw SignInError.notOpenCompany
        } catch {
            throw SignInError.unreachable
        }
    }
}
