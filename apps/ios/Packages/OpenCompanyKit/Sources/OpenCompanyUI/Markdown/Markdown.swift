import Foundation
import OpenCompanyKit
import SwiftUI

struct MarkdownBlock: Identifiable, Hashable {
    enum Kind: Hashable {
        case paragraph
        case heading(Int)
        case code
        case rule
        case row(header: Bool)
    }

    enum Marker: Hashable {
        case bullet
        case number(Int)
    }

    var id: Int
    var kind: Kind
    var text: AttributedString
    var depth = 0
    var quote = 0
    var marker: Marker?
    var cells: [AttributedString] = []
}

final class MarkdownCache: @unchecked Sendable {
    static let shared = MarkdownCache()

    private final class Box {
        let blocks: [MarkdownBlock]
        init(_ blocks: [MarkdownBlock]) { self.blocks = blocks }
    }

    private let cache = NSCache<NSString, Box>()

    init() {
        cache.countLimit = 600
    }

    func blocks(_ source: String) -> [MarkdownBlock] {
        if let box = cache.object(forKey: source as NSString) { return box.blocks }
        let blocks = Markdown.parse(source)
        cache.setObject(Box(blocks), forKey: source as NSString)
        return blocks
    }
}

enum Markdown {
    static func parse(_ source: String) -> [MarkdownBlock] {
        let options = AttributedString.MarkdownParsingOptions(
            allowsExtendedAttributes: false,
            interpretedSyntax: .full,
            failurePolicy: .returnPartiallyParsedIfPossible
        )
        guard let parsed = try? AttributedString(markdown: source, options: options) else {
            return [MarkdownBlock(id: 0, kind: .paragraph, text: AttributedString(source))]
        }
        var blocks: [MarkdownBlock] = []
        var seenItems = Set<Int>()
        var rows: [Int: Int] = [:]
        for (intent, range) in parsed.runs[\.presentationIntent] {
            let text = styled(AttributedString(parsed[range]))
            let components = intent?.components ?? []
            guard let leaf = components.first else {
                append(&blocks, MarkdownBlock(id: blocks.count, kind: .paragraph, text: text), merging: nil)
                continue
            }
            var block = MarkdownBlock(id: leaf.identity, kind: .paragraph, text: text)
            var lists: [PresentationIntent.Kind] = []
            var itemIdentity: Int?
            var ordinal = 1
            for component in components {
                switch component.kind {
                case .header(let level): block.kind = .heading(level)
                case .codeBlock: block.kind = .code
                case .thematicBreak: block.kind = .rule
                case .blockQuote: block.quote += 1
                case .orderedList, .unorderedList: lists.append(component.kind)
                case .listItem(let number):
                    if itemIdentity == nil {
                        itemIdentity = component.identity
                        ordinal = number
                    }
                case .tableCell(let column):
                    block.cells = [text]
                    block.id = column
                case .tableHeaderRow:
                    block.kind = .row(header: true)
                    block.id = component.identity
                case .tableRow(let index):
                    block.kind = .row(header: false)
                    block.id = component.identity * 10_000 + index
                default: break
                }
            }
            block.depth = lists.count
            if let itemIdentity, seenItems.insert(itemIdentity).inserted {
                block.marker = lists.first.map { kind in
                    if case .orderedList = kind { return .number(ordinal) }
                    return .bullet
                }
            }
            if case .row = block.kind {
                let rowId = block.id
                if let index = rows[rowId] {
                    blocks[index].cells.append(text)
                } else {
                    rows[rowId] = blocks.count
                    blocks.append(MarkdownBlock(id: rowId, kind: block.kind, text: AttributedString(), cells: [text]))
                }
                continue
            }
            append(&blocks, block, merging: leaf.identity)
        }
        return blocks.enumerated().map { index, block in
            var block = block
            block.id = index
            if block.kind == .code, block.text.characters.last == "\n" {
                block.text.characters.removeLast()
            }
            return block
        }
    }

    private static func append(_ blocks: inout [MarkdownBlock], _ block: MarkdownBlock, merging identity: Int?) {
        if let identity, let last = blocks.last, last.id == identity, last.kind == block.kind {
            blocks[blocks.count - 1].text += block.text
        } else {
            blocks.append(block)
        }
    }

    private static func styled(_ text: AttributedString) -> AttributedString {
        var text = text
        for run in text.runs {
            guard let link = run.link else { continue }
            if link.scheme == Mentions.linkScheme {
                text[run.range].link = nil
                text[run.range].foregroundColor = .ocInfo
                text[run.range].font = .body.weight(.semibold)
            }
        }
        for (intent, range) in text.runs[\.inlinePresentationIntent] where intent?.contains(.code) == true {
            text[range].font = .system(.callout, design: .monospaced)
            text[range].backgroundColor = Color.ocMuted
        }
        return text
    }
}

struct MarkdownView: View {
    var source: String
    var compact = false
    var secondary = false

    var body: some View {
        let blocks = MarkdownCache.shared.blocks(source)
        VStack(alignment: .leading, spacing: compact ? 6 : 12) {
            ForEach(blocks) { block in
                BlockView(block: block, compact: compact, secondary: secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct BlockView: View {
    var block: MarkdownBlock
    var compact: Bool
    var secondary: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            if block.depth > 0 {
                Group {
                    switch block.marker {
                    case .bullet: Text("•")
                    case .number(let number): Text("\(number).").monospacedDigit()
                    case nil: Text("")
                    }
                }
                .foregroundStyle(Color.ocMutedForeground)
                .frame(minWidth: 14, alignment: .trailing)
            }
            content
        }
        .padding(.leading, CGFloat(max(0, block.depth - 1)) * 18)
        .padding(.leading, block.quote > 0 ? 14 : 0)
        .overlay(alignment: .leading) {
            if block.quote > 0 {
                Capsule().fill(Color.ocBorder).frame(width: 3)
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch block.kind {
        case .paragraph:
            Text(block.text)
                .foregroundStyle(block.quote > 0 || secondary ? Color.ocMutedForeground : Color.ocForeground)
                .fixedSize(horizontal: false, vertical: true)
        case .heading(let level):
            Text(block.text)
                .font(Self.font(level, compact: compact))
                .foregroundStyle(Color.ocForeground)
                .padding(.top, compact ? 2 : 8)
                .accessibilityAddTraits(.isHeader)
        case .code:
            ScrollView(.horizontal, showsIndicators: false) {
                Text(block.text)
                    .font(.system(.callout, design: .monospaced))
                    .foregroundStyle(Color.ocForeground)
                    .padding(12)
            }
            .background(Color.ocMuted, in: .rect(cornerRadius: 10, style: .continuous))
        case .rule:
            Divider().padding(.vertical, 4)
        case .row(let header):
            HStack(alignment: .top, spacing: 12) {
                ForEach(Array(block.cells.enumerated()), id: \.offset) { _, cell in
                    Text(cell)
                        .font(header ? .subheadline.weight(.semibold) : .subheadline)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.vertical, 4)
            .overlay(alignment: .bottom) { Divider() }
        }
    }

    private static func font(_ level: Int, compact: Bool) -> Font {
        switch level {
        case 1: compact ? .title3.bold() : .title2.bold()
        case 2: compact ? .headline : .title3.bold()
        default: .headline
        }
    }
}
