import Foundation

struct EventStreamParser {
    enum Event: Equatable {
        case message(String)
        case failure(String)
        case done
    }

    private var name = ""
    private var data: [String] = []

    mutating func feed(_ line: String) -> Event? {
        if line.isEmpty { return dispatch() }
        if line.hasPrefix(":") { return nil }
        let field: Substring
        var value: Substring
        if let colon = line.firstIndex(of: ":") {
            field = line[..<colon]
            value = line[line.index(after: colon)...]
            if value.hasPrefix(" ") { value = value.dropFirst() }
        } else {
            field = Substring(line)
            value = ""
        }
        switch field {
        case "event": name = String(value)
        case "data": data.append(String(value))
        default: break
        }
        return nil
    }

    private mutating func dispatch() -> Event? {
        defer {
            name = ""
            data = []
        }
        switch name {
        case "done": return .done
        case "error": return .failure(data.joined(separator: "\n"))
        default: return data.isEmpty ? nil : .message(data.joined(separator: "\n"))
        }
    }
}
