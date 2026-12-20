import CryptoKit
import Foundation
import Testing
@testable import OpenCompanyKit

struct WebPushTests {
    struct Sample: Decodable {
        var privateKey: String
        var publicKey: String
        var auth: String
        var body: String
        var payload: String
    }

    private func sample() throws -> (Sample, WebPushKeys) {
        let sample = try JSONDecoder().decode(Sample.self, from: Fixture.data("webpush"))
        let privateKey = try P256.KeyAgreement.PrivateKey(rawRepresentation: #require(Data(base64URLEncoded: sample.privateKey)))
        return (sample, WebPushKeys(privateKey: privateKey, authSecret: try #require(Data(base64URLEncoded: sample.auth))))
    }

    @Test func decryptsWhatWebPushEncrypts() throws {
        let (sample, keys) = try sample()
        #expect(keys.subscriptionKeys.p256dh == sample.publicKey)
        let plaintext = try keys.decrypt(#require(Data(base64URLEncoded: sample.body)))
        #expect(String(decoding: plaintext, as: UTF8.self) == sample.payload)
        let message = try JSONDecoder.api.decode(PushMessage.self, from: plaintext)
        #expect(message.title == "Sara Lee in #engineering")
    }

    @Test func rejectsTamperedPayloads() throws {
        let (sample, keys) = try sample()
        var body = try #require(Data(base64URLEncoded: sample.body))
        body[body.count - 1] ^= 0x01
        #expect(throws: (any Error).self) { try keys.decrypt(body) }
        #expect(throws: (any Error).self) { try WebPushKeys().decrypt(try #require(Data(base64URLEncoded: sample.body))) }
        #expect(throws: WebPushError.malformed) { try keys.decrypt(Data([1, 2, 3])) }
    }

    @Test func picksTheAccountWhoseKeysOpenThePush() throws {
        let (sample, keys) = try sample()
        let keychain = MemorySecrets()
        let store = PushKeyStore(keychain: keychain)
        let server = try #require(URL(string: "https://acme.example.com"))
        let other = Account(server: server, user: AppSession.User(id: "other", name: "Other"))
        let mine = Account(server: server, user: AppSession.User(id: "mine", name: "Mine"))
        _ = try store.keysCreatingIfNeeded(for: other.id)
        try keychain.set(keys.privateKey.rawRepresentation + keys.authSecret, for: "push.\(mine.id)")
        let push = try #require(ReceivedPush.open(sample.body, accounts: [other, mine], keys: store))
        #expect(push.account == mine)
        #expect(push.link?.absoluteString.hasPrefix("https://acme.example.com/acme/c/") == true)
    }

    @Test func generatesSubscriptionKeys() throws {
        let keys = WebPushKeys()
        #expect(try #require(Data(base64URLEncoded: keys.subscriptionKeys.p256dh)).count == 65)
        #expect(try #require(Data(base64URLEncoded: keys.subscriptionKeys.auth)).count == 16)
    }
}
