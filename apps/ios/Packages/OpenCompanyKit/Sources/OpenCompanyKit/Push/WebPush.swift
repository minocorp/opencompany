import CryptoKit
import Foundation

public struct WebPushKeys: Sendable {
    public let privateKey: P256.KeyAgreement.PrivateKey
    public let authSecret: Data

    public init(privateKey: P256.KeyAgreement.PrivateKey = .init(), authSecret: Data = WebPushKeys.randomSecret()) {
        self.privateKey = privateKey
        self.authSecret = authSecret
    }

    public var subscriptionKeys: PushSubscriptionKeys {
        PushSubscriptionKeys(
            p256dh: privateKey.publicKey.x963Representation.base64URLEncoded,
            auth: authSecret.base64URLEncoded
        )
    }

    public static func randomSecret() -> Data {
        var bytes = [UInt8](repeating: 0, count: 16)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return Data(bytes)
    }

    public func decrypt(_ body: Data) throws -> Data {
        let bytes = [UInt8](body)
        guard bytes.count > 21 else { throw WebPushError.malformed }
        let salt = Data(bytes[0..<16])
        let recordSize = bytes[16..<20].reduce(0) { $0 << 8 | Int($1) }
        let keyLength = Int(bytes[20])
        guard keyLength == 65, bytes.count > 21 + keyLength + 16, recordSize >= 18 else { throw WebPushError.malformed }
        let senderKeyData = Data(bytes[21..<(21 + keyLength)])
        let record = Data(bytes[(21 + keyLength)...])
        guard record.count <= recordSize else { throw WebPushError.malformed }

        let senderKey = try P256.KeyAgreement.PublicKey(x963Representation: senderKeyData)
        let shared = try privateKey.sharedSecretFromKeyAgreement(with: senderKey)
        let keyInfo = Data("WebPush: info\0".utf8) + privateKey.publicKey.x963Representation + senderKeyData
        let inputKey = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: authSecret, sharedInfo: keyInfo, outputByteCount: 32)
        let contentKey = HKDF<SHA256>.deriveKey(
            inputKeyMaterial: inputKey,
            salt: salt,
            info: Data("Content-Encoding: aes128gcm\0".utf8),
            outputByteCount: 16
        )
        let nonce = HKDF<SHA256>.deriveKey(
            inputKeyMaterial: inputKey,
            salt: salt,
            info: Data("Content-Encoding: nonce\0".utf8),
            outputByteCount: 12
        )
        let sealed = try AES.GCM.SealedBox(
            nonce: AES.GCM.Nonce(data: nonce.withUnsafeBytes { Data($0) }),
            ciphertext: record.dropLast(16),
            tag: record.suffix(16)
        )
        let padded = try AES.GCM.open(sealed, using: contentKey)
        guard let delimiter = padded.lastIndex(where: { $0 != 0 }), padded[delimiter] == 2 else { throw WebPushError.malformed }
        return padded[padded.startIndex..<delimiter]
    }
}

public enum WebPushError: Error, Hashable, Sendable {
    case malformed
}

public struct PushKeyStore: Sendable {
    public static let shared = PushKeyStore(keychain: Keychain.shared)

    private let keychain: any SecretStore

    public init(keychain: any SecretStore) {
        self.keychain = keychain
    }

    public func keys(for accountId: String) -> WebPushKeys? {
        guard let data = keychain.data(for: "push.\(accountId)"), data.count == 48,
              let privateKey = try? P256.KeyAgreement.PrivateKey(rawRepresentation: data.prefix(32))
        else { return nil }
        return WebPushKeys(privateKey: privateKey, authSecret: data.suffix(16))
    }

    public func keysCreatingIfNeeded(for accountId: String) throws -> WebPushKeys {
        if let keys = keys(for: accountId) { return keys }
        let keys = WebPushKeys()
        try keychain.set(keys.privateKey.rawRepresentation + keys.authSecret, for: "push.\(accountId)")
        return keys
    }
}
