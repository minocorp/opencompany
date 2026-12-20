import AuthenticationServices
import OpenCompanyKit
import SwiftUI

struct OnboardingView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.webAuthenticationSession) private var webAuthentication
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""
    @State private var busy = false
    @State private var error: String?
    @State private var outdated: ServerAddress?
    @FocusState private var focused: Bool
    var cancellable = false

    var body: some View {
        NavigationStack {
            Group {
                if let outdated {
                    ServerTooOldView(server: outdated.display) {
                        self.outdated = nil
                        address = ""
                        focused = true
                    }
                } else {
                    form
                }
            }
            .toolbar {
                if cancellable {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancel", systemImage: "xmark") { app.addingAccount = false }
                    }
                }
            }
        }
        .onAppear {
            if address.isEmpty, app.pendingInvitation != nil { focused = true }
        }
    }

    private var form: some View {
        ScrollView {
            VStack(spacing: 0) {
                BrandMark(size: 88)
                Text("opencompany")
                    .font(.largeTitle.bold())
                    .padding(.top, 22)
                Text(app.pendingInvitation == nil ? "Enter your company’s server\nor paste an invite link." : "Enter the server your invite\ncame from to join.")
                    .font(.body)
                    .foregroundStyle(Color.ocMutedForeground)
                    .multilineTextAlignment(.center)
                    .padding(.top, 6)
                HStack(spacing: 10) {
                    Image(systemName: "globe")
                        .foregroundStyle(Color.ocMutedForeground)
                    TextField("acme.example.com", text: $address)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.continue)
                        .focused($focused)
                        .onSubmit(start)
                }
                .padding(.horizontal, 16)
                .frame(height: 52)
                .background(Color.ocField, in: .rect(cornerRadius: 14, style: .continuous))
                .padding(.top, 28)
                Button(action: start) {
                    ZStack {
                        Text("Continue").opacity(busy ? 0 : 1)
                        if busy { ProgressView().tint(Color.ocPrimaryForeground) }
                    }
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .frame(height: 52)
                }
                .buttonStyle(.borderedProminent)
                .buttonBorderShape(.roundedRectangle(radius: 14))
                .tint(Color.ocPrimary)
                .foregroundStyle(Color.ocPrimaryForeground)
                .disabled(busy || ServerAddress(address) == nil)
                .padding(.top, 12)
                if let error {
                    Text(error)
                        .font(.subheadline)
                        .foregroundStyle(Color.ocDestructive)
                        .multilineTextAlignment(.center)
                        .padding(.top, 14)
                        .transition(.opacity)
                }
            }
            .frame(maxWidth: 420)
            .padding(.horizontal, 24)
            .padding(.top, 72)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Color.ocBackground)
        .animation(.default, value: error)
    }

    private func start() {
        guard !busy, let server = ServerAddress(address) else { return }
        if let invitation = server.invitation { app.pendingInvitation = invitation }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                try await ServerCheck.check(server.url)
                let signIn = SignIn(server: server.url)
                let callback = try await webAuthentication.authenticate(
                    using: signIn.url,
                    callback: .customScheme(SignIn.callbackScheme),
                    preferredBrowserSession: .ephemeral,
                    additionalHeaderFields: [:]
                )
                let (account, token) = try await signIn.finish(with: callback)
                await app.signedIn(account, token: token)
            } catch SignInError.outdated {
                outdated = server
            } catch let failure as ASWebAuthenticationSessionError where failure.code == .canceledLogin {
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

struct ServerTooOldView: View {
    var server: String
    var retry: () -> Void
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            Image(systemName: "exclamationmark.circle")
                .font(.system(size: 48, weight: .regular))
                .foregroundStyle(Color.ocWarning)
            Text("\(server) needs an update")
                .font(.title2.weight(.semibold))
                .multilineTextAlignment(.center)
                .padding(.top, 18)
            Text("This app works with newer opencompany servers. Ask whoever runs your server to update it.")
                .font(.body)
                .foregroundStyle(Color.ocMutedForeground)
                .multilineTextAlignment(.center)
                .padding(.top, 10)
            Spacer()
            Button("Use another server", action: retry)
                .font(.headline)
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(Color.ocMuted, in: .rect(cornerRadius: 14, style: .continuous))
                .foregroundStyle(Color.ocForeground)
        }
        .frame(maxWidth: 420)
        .padding(.horizontal, 24)
        .padding(.bottom, 40)
        .frame(maxWidth: .infinity)
        .background(Color.ocBackground)
    }
}
