import SwiftUI

struct BotsView: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    List {
      if wrist.snapshot.bots.isEmpty {
        Text("No bots on this computer").font(Fonts.line).foregroundStyle(Palette.muted)
      }
      ForEach(wrist.snapshot.bots) { bot in
        NavigationLink(value: Route.bot(bot.id)) {
          Row(title: bot.name, line: Words.botLine(bot), tint: Palette.bot(bot.state)) { Image(systemName: "cpu").foregroundStyle(Color(css: bot.color)) }
        }
      }
    }
    .navigationTitle("My bots")
  }
}

struct BotView: View {
  @EnvironmentObject private var wrist: Wrist
  let id: Int
  @State private var confirming = false
  @State private var sent: String?

  var body: some View {
    let snapshot = wrist.snapshot
    ScrollView {
      if let bot = snapshot.bots.first(where: { $0.id == id }) {
        if confirming {
          confirm(bot, computer: snapshot.current?.name ?? "")
        } else {
          details(bot)
        }
      } else {
        Notice(symbol: "xmark", color: Palette.muted, title: "Bot removed", lines: ["This bot no longer exists."])
      }
    }
    .navigationTitle(snapshot.bots.first(where: { $0.id == id })?.name ?? "Bot")
  }

  @ViewBuilder
  private func details(_ bot: WatchBot) -> some View {
    VStack(spacing: 8) {
      if let last = bot.last {
        ZStack {
          Ring(value: last.result == "running" ? 0.5 : 1, color: Palette.run(last.result), width: 5)
          Image(systemName: symbol(last.result)).font(Fonts.big).foregroundStyle(Palette.run(last.result))
        }
        .frame(width: 56, height: 56)
        Text("Last run").font(Fonts.line).foregroundStyle(Palette.muted)
        Text(last.text.isEmpty ? result(last.result) : last.text).font(Fonts.row).foregroundStyle(Palette.text).multilineTextAlignment(.center)
        Text([Words.duration(last.duration), Words.ago(last.at)].filter { !$0.isEmpty }.joined(separator: " · ")).font(Fonts.line).foregroundStyle(Palette.muted)
      } else {
        Text("Never ran").font(Fonts.row).foregroundStyle(Palette.muted)
      }
      runButton(bot)
    }
  }

  @ViewBuilder
  private func runButton(_ bot: WatchBot) -> some View {
    switch wrist.outcome(sent) {
    case .waiting:
      Pill(title: "Starting", primary: false) {}.disabled(true)
    case let .failed(problem):
      Text(problem).font(Fonts.line).foregroundStyle(Palette.lost).multilineTextAlignment(.center)
      Pill(title: "Try again") { confirming = true }.disabled(!wrist.snapshot.live)
    default:
      if bot.state == "needs" {
        Text("Check its work before it continues.").font(Fonts.line).foregroundStyle(Palette.waiting).multilineTextAlignment(.center)
        Pill(title: "Open on phone") { wrist.open(agent: nil) }
      } else if bot.state == "running" || wrist.outcome(sent) == .sent {
        Pill(title: "Running", primary: false) {}.disabled(true)
      } else {
        Pill(title: "Run now") { confirming = true }.disabled(!wrist.snapshot.live)
      }
    }
  }

  private func confirm(_ bot: WatchBot, computer: String) -> some View {
    VStack(spacing: 8) {
      Text("Run it now?").font(Fonts.big).foregroundStyle(Palette.text)
      Text([computer, bot.project].filter { !$0.isEmpty }.joined(separator: " · ")).font(Fonts.line).foregroundStyle(Palette.muted)
      Pill(title: "Confirm") {
        sent = wrist.run(bot: bot.id)
        confirming = false
      }
      .disabled(!wrist.snapshot.live)
      Pill(title: "Cancel", primary: false) { confirming = false }
    }
  }

  private func symbol(_ result: String) -> String {
    switch result {
    case "passed", "done": return "checkmark"
    case "failed": return "xmark"
    case "running": return "ellipsis"
    default: return "minus"
    }
  }

  private func result(_ result: String) -> String {
    switch result {
    case "passed": return "Everything passed"
    case "done": return "Done"
    case "failed": return "Failed"
    case "running": return "Running"
    default: return "Skipped"
    }
  }
}
