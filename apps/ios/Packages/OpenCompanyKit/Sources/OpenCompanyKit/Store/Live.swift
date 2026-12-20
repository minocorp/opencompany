import Foundation
import GRDB
import Observation

@MainActor
@Observable
public final class Live<Value: Sendable & Equatable> {
    public private(set) var value: Value
    @ObservationIgnored private var cancellable: AnyDatabaseCancellable?

    public init(_ initial: Value) {
        value = initial
    }

    public convenience init(_ store: Store, initial: Value, _ fetch: @escaping @Sendable (Database) throws -> Value) {
        self.init(initial)
        observe(store, fetch)
    }

    public func observe(_ store: Store, _ fetch: @escaping @Sendable (Database) throws -> Value) {
        cancellable?.cancel()
        cancellable = ValueObservation.tracking(fetch)
            .removeDuplicates()
            .start(in: store.writer, scheduling: .immediate) { _ in
            } onChange: { [weak self] value in
                MainActor.assumeIsolated { self?.value = value }
            }
    }

    public func stop() {
        cancellable?.cancel()
        cancellable = nil
    }
}
