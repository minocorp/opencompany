import Foundation
import LiveKit

final class RoomObserver: NSObject, RoomDelegate, Sendable {
    enum Change: Sendable {
        case participants, tracks, speaking, connection, disconnected
        case data(String)
    }

    private let changed: @Sendable (Change) -> Void

    init(_ changed: @escaping @Sendable (Change) -> Void) {
        self.changed = changed
    }

    func room(_ room: Room, didUpdateConnectionState connectionState: ConnectionState, from oldConnectionState: ConnectionState) {
        changed(.connection)
    }

    func room(_ room: Room, didDisconnectWithError error: LiveKitError?) {
        changed(.disconnected)
    }

    func room(_ room: Room, participantDidConnect participant: RemoteParticipant) {
        changed(.participants)
    }

    func room(_ room: Room, participantDidDisconnect participant: RemoteParticipant) {
        changed(.participants)
    }

    func room(_ room: Room, didUpdateSpeakingParticipants participants: [Participant]) {
        changed(.speaking)
    }

    func room(_ room: Room, participant: Participant, didUpdateName name: String) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: LocalParticipant, didPublishTrack publication: LocalTrackPublication) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: LocalParticipant, didUnpublishTrack publication: LocalTrackPublication) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: RemoteParticipant, didPublishTrack publication: RemoteTrackPublication) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: RemoteParticipant, didUnpublishTrack publication: RemoteTrackPublication) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: RemoteParticipant, didSubscribeTrack publication: RemoteTrackPublication) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: RemoteParticipant, didUnsubscribeTrack publication: RemoteTrackPublication) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: Participant, trackPublication: TrackPublication, didUpdateIsMuted isMuted: Bool) {
        changed(.tracks)
    }

    func room(_ room: Room, participant: RemoteParticipant?, didReceiveData data: Data, forTopic topic: String, encryptionType: EncryptionType) {
        changed(.data(topic))
    }
}
