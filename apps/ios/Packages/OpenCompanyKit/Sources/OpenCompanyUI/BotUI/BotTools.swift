import OpenCompanyKit
import SwiftUI

@MainActor
@Observable
final class BotToolRun {
    var running: AvailableTool?
    var note: BotNote?
    var form: BotForm?

    func run(_ tool: AvailableTool, surface: ToolSurface, context: ToolContext, session: WorkspaceSession) async {
        guard running == nil else { return }
        running = tool
        note = nil
        defer { running = nil }
        do {
            let outcome = try await session.invoke(tool.name, of: tool.botId, surface: surface, context: context)
            if let form = outcome.form, outcome.status == .completed {
                self.form = BotForm(botId: tool.botId, form: form)
                return
            }
            if outcome.status == .deferred {
                note = BotNote(text: String(localized: "\(tool.botName) is working on it"), tone: .reply)
                return
            }
            note = BotNote.of(outcome)
        } catch {
            note = .failure(error.localizedDescription)
        }
    }
}

struct BotToolsSection: View {
    var tools: [AvailableTool]
    var run: (AvailableTool) -> Void

    var body: some View {
        if !tools.isEmpty {
            Section("Bots") {
                ForEach(tools) { tool in
                    Button {
                        run(tool)
                    } label: {
                        Label {
                            Text(tool.label)
                            Text(tool.botName)
                        } icon: {
                            Image(systemName: "puzzlepiece.extension")
                        }
                    }
                }
            }
        }
    }
}

struct BotToolStatus: View {
    var run: BotToolRun

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let tool = run.running {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.mini)
                    Text("\(tool.botName) · \(tool.label)")
                        .font(.footnote)
                        .foregroundStyle(Color.ocMutedForeground)
                        .lineLimit(1)
                }
                .padding(.horizontal, 4)
            } else if let note = run.note {
                BotNoteRow(note: note)
            }
        }
        .animation(.snappy(duration: 0.2), value: run.note)
        .sheet(item: Binding { run.form } set: { run.form = $0 }) { form in
            BotFormSheet(form: form)
        }
    }
}
