import SwiftUI

struct ConversationView: View {
  @EnvironmentObject private var wrist: Wrist
  let id: Int
  @State private var draft = ""
  @State private var sent: String?

  var body: some View {
    let agent = wrist.snapshot.agents.first { $0.id == id }
    ScrollView {
      if let agent {
        if let sent {
          result(agent, outcome: wrist.outcome(sent))
        } else if !draft.isEmpty {
          review(agent)
        } else {
          talk(agent)
        }
      } else {
        Notice(symbol: "xmark", color: Palette.muted, title: "Session ended", lines: ["Pick the agent again."])
      }
    }
    .navigationTitle(agent?.name ?? "Conversation")
    .onAppear { wrist.conversation(agent: id) }
  }

  private func talk(_ agent: WatchAgent) -> some View {
    VStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 4) {
        switch wrist.said[id] {
        case .none:
          ProgressView()
        case let .some(text):
          Text(text ?? "Nothing new from \(agent.name).").font(Fonts.row).foregroundStyle(Palette.text).secret()
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(12)
      .background(Palette.card, in: RoundedRectangle(cornerRadius: 16))
      dictate("Dictate reply", primary: true)
    }
  }

  private func review(_ agent: WatchAgent) -> some View {
    VStack(spacing: 8) {
      Text("To \(agent.name)").font(Fonts.line).foregroundStyle(Palette.muted)
      Text(draft).font(Fonts.big).foregroundStyle(Palette.text).multilineTextAlignment(.center)
      Pill(title: "Send") { sent = wrist.say(agent: agent, text: draft) }.disabled(!wrist.snapshot.live)
      dictate("Dictate again", primary: false)
    }
  }

  @ViewBuilder
  private func result(_ agent: WatchAgent, outcome: Outcome?) -> some View {
    switch outcome {
    case .sent:
      VStack(spacing: 10) {
        Notice(symbol: "checkmark", color: Palette.done, title: "Message sent", lines: [[agent.name, agent.project].filter { !$0.isEmpty }.joined(separator: " · ")])
        Pill(title: "View conversation", primary: false) {
          draft = ""
          sent = nil
          wrist.conversation(agent: id)
        }
      }
    case let .failed(problem):
      VStack(spacing: 10) {
        Notice(symbol: "exclamationmark", color: Palette.lost, title: "Sending failed", lines: ["Draft saved", problem])
        Pill(title: "Try again") { sent = nil }
      }
    default:
      ProgressView().frame(maxWidth: .infinity)
    }
  }

  private func dictate(_ title: String, primary: Bool) -> some View {
    TextFieldLink(prompt: Text(title)) {
      Text(title).font(Fonts.row).frame(maxWidth: .infinity, minHeight: 44)
        .background(primary ? Palette.accent : Palette.card, in: Capsule())
        .foregroundStyle(primary ? Palette.accentInk : Palette.text)
    } onSubmit: { text in
      draft = text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    .buttonStyle(.plain)
  }
}
