import SwiftUI

enum Route: Hashable {
  case queue
  case request(String)
  case agent(Int)
  case conversation(Int)
  case bots
  case bot(Int)
  case usage
  case spend
  case settings
  case focus
  case alerts
  case privacy
  case computers
}

@MainActor
final class Router: ObservableObject {
  static let shared = Router()
  @Published var path: [Route] = []
}

struct Private: ViewModifier {
  @AppStorage(PrivacyView.key) private var hide = true

  func body(content: Content) -> some View {
    content.privacySensitive(hide)
  }
}

extension View {
  func secret() -> some View { modifier(Private()) }
}

struct RootView: View {
  @EnvironmentObject private var wrist: Wrist
  @EnvironmentObject private var router: Router

  var body: some View {
    if wrist.snapshot.linked {
      NavigationStack(path: $router.path) {
        TabView {
          if wrist.snapshot.live { OverviewPage() } else { OfflinePage() }
          AgentsPage()
          ShortcutsPage()
        }
        .tabViewStyle(.verticalPage)
        .navigationDestination(for: Route.self) { route in screen(route) }
      }
    } else {
      LinkView()
    }
  }

  @ViewBuilder
  private func screen(_ route: Route) -> some View {
    switch route {
    case .queue: QueueView()
    case let .request(key): RequestView(key: key)
    case let .agent(id): AgentView(id: id)
    case let .conversation(id): ConversationView(id: id)
    case .bots: BotsView()
    case let .bot(id): BotView(id: id)
    case .usage: UsageView()
    case .spend: SpendView()
    case .settings: SettingsView()
    case .focus: FocusView()
    case .alerts: AlertsView()
    case .privacy: PrivacyView()
    case .computers: ComputersView()
    }
  }
}

struct LinkView: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        Notice(symbol: "iphone", color: Palette.accent, title: "Connect to Octo", lines: ["Open Octo on your phone", "and confirm the link."])
        Pill(title: wrist.linking ? "Waiting for your phone" : "Link") { wrist.link() }.disabled(wrist.linking)
      }
    }
  }
}

struct OverviewPage: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    let snapshot = wrist.snapshot
    VStack(spacing: 10) {
      HStack(spacing: 18) {
        Counter(value: snapshot.counts.agents, label: "Agents", fill: snapshot.counts.agents == 0 ? 0 : Double(snapshot.counts.working) / Double(snapshot.counts.agents), color: Palette.accent)
        Counter(value: snapshot.counts.bots, label: "Bots", fill: snapshot.counts.bots == 0 ? 0 : 1, color: Palette.terminal)
      }
      Text(snapshot.waiting == 0 ? "Nobody is waiting" : "\(Words.requests(snapshot.waiting)) waiting")
        .font(Fonts.line).foregroundStyle(snapshot.waiting == 0 ? Palette.muted : Palette.waiting)
      NavigationLink(value: Route.queue) {
        Text(snapshot.waiting == 0 ? "Open queue" : "\(snapshot.waiting) to review  ›").font(Fonts.row).frame(maxWidth: .infinity, minHeight: 44)
      }
      .buttonStyle(.plain)
      .background(Palette.accent, in: Capsule())
      .foregroundStyle(Palette.accentInk)
    }
    .navigationTitle("Octo")
  }
}

struct Counter: View {
  let value: Int
  let label: String
  let fill: Double
  let color: Color

  var body: some View {
    VStack(spacing: 4) {
      ZStack {
        Ring(value: fill, color: color, width: 5)
        Text("\(value)").font(Fonts.big).foregroundStyle(Palette.text)
      }
      .frame(width: 52, height: 52)
      Text(label).font(Fonts.line).foregroundStyle(Palette.muted)
    }
  }
}

struct OfflinePage: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        Notice(symbol: "exclamationmark", color: Palette.lost, title: "No connection", lines: ["Last sync", Words.ago(wrist.synced.map { $0.timeIntervalSince1970 * 1000 })])
        Pill(title: "Reconnect") { wrist.refresh() }
      }
    }
    .navigationTitle(wrist.snapshot.current?.name ?? "Octo")
  }
}

struct AgentsPage: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    List {
      if wrist.snapshot.agents.isEmpty {
        Text("No agents running").font(Fonts.line).foregroundStyle(Palette.muted)
      }
      ForEach(wrist.snapshot.agents) { agent in
        NavigationLink(value: Route.agent(agent.id)) {
          Row(title: agent.name, line: Words.agentLine(agent), tint: Palette.agent(agent.state)) { KindMark(kind: agent.kind, color: Palette.agent(agent.state)) }.secret()
        }
      }
    }
    .navigationTitle("Agents")
  }
}

struct KindMark: View {
  let kind: String
  let color: Color

  var body: some View {
    if kind == "terminal" {
      Text("›_").font(Fonts.row).foregroundStyle(Palette.terminal)
    } else {
      ZStack {
        Ring(value: 1, color: color, width: 3)
        Text(String(kind.prefix(1)).uppercased()).font(Fonts.line).foregroundStyle(Palette.text)
      }
    }
  }
}

struct ShortcutsPage: View {
  @EnvironmentObject private var wrist: Wrist
  @State private var told: String?

  var body: some View {
    let snapshot = wrist.snapshot
    List {
      NavigationLink(value: Route.bots) {
        Row(title: "My bots", line: snapshot.counts.bots == 1 ? "1 bot" : "\(snapshot.counts.bots) bots", tint: Palette.muted) { Image(systemName: "cpu").foregroundStyle(Palette.terminal) }
      }
      NavigationLink(value: Route.usage) {
        Row(title: "Usage and spend", line: snapshot.spend.map { Words.money($0.total) } ?? "Plan usage", tint: Palette.muted) { Ring(value: (snapshot.usage.first?.used ?? 0) / 100, color: Palette.accent, width: 3) }
      }
      if let octo = snapshot.octo, octo.enabled {
        TextFieldLink(prompt: Text("Tell Octo")) {
          Row(title: "Tell Octo", line: outcomeLine, tint: Palette.muted) { Image(systemName: "mic.fill").foregroundStyle(Palette.accent) }
        } onSubmit: { text in
          told = wrist.tellOcto(text)
        }
        .disabled(!snapshot.live || octo.thinking)
      }
      NavigationLink(value: Route.settings) {
        Row(title: "Settings", line: "Focus and alerts", tint: Palette.muted) { Text("≡").font(Fonts.big).foregroundStyle(Palette.muted) }
      }
    }
    .navigationTitle("Shortcuts")
  }

  private var outcomeLine: String {
    switch wrist.outcome(told) {
    case .waiting: return "Sending"
    case .sent: return "Sent to Octo"
    case let .failed(problem): return problem
    case nil: return "Dictate a message"
    }
  }
}

struct QueueView: View {
  @EnvironmentObject private var wrist: Wrist
  @EnvironmentObject private var router: Router

  var body: some View {
    let requests = wrist.snapshot.requests
    Group {
      if requests.isEmpty {
        ScrollView {
          VStack(spacing: 10) {
            Notice(symbol: "checkmark", color: Palette.done, title: "Queue clear", lines: ["No requests", "waiting for you."])
            Pill(title: "Home", primary: false) { router.path = [] }
          }
        }
      } else {
        List(requests) { request in
          NavigationLink(value: Route.request(request.key)) {
            Row(title: request.name, line: request.onWatch ? "\(Words.ago(request.since)) · \(request.project)" : request.note, tint: Palette.waiting) {
              KindMark(kind: request.agentKind, color: Palette.waiting)
            }
            .secret()
          }
        }
      }
    }
    .navigationTitle("Queue")
  }
}

struct RequestView: View {
  @EnvironmentObject private var wrist: Wrist
  let key: String
  @State private var sent: String?
  @State private var allowed = true
  @State private var kept: WatchRequest?

  var body: some View {
    let request = wrist.snapshot.requests.first { $0.key == key } ?? kept
    ScrollView {
      if let sent, let request {
        answered(request, outcome: wrist.outcome(sent))
      } else if let request, request.onWatch, let decision = request.decision {
        VStack(spacing: 8) {
          Text(request.question).font(Fonts.big).foregroundStyle(Palette.text).multilineTextAlignment(.center).secret()
          if !request.detail.isEmpty {
            Text(request.detail).font(Fonts.line).foregroundStyle(Palette.muted).multilineTextAlignment(.center).secret()
          }
          Text("\(request.name) · \(Words.ago(request.since))").font(Fonts.line).foregroundStyle(Palette.muted)
          Pill(title: "Allow once") { answer(request, decision: decision, allow: true) }.disabled(!wrist.snapshot.live)
          Pill(title: "Deny", primary: false, tint: Palette.deny) { answer(request, decision: decision, allow: false) }.disabled(!wrist.snapshot.live)
        }
      } else if let request {
        VStack(spacing: 10) {
          Notice(symbol: "iphone", color: Palette.waiting, title: request.name, lines: [request.note]).secret()
          Pill(title: "Open on phone") { wrist.open(agent: request.agent) }
        }
      } else {
        Notice(symbol: "checkmark", color: Palette.done, title: "Already answered", lines: ["This request is no longer waiting."])
      }
    }
    .navigationTitle(request?.onWatch == true && sent == nil ? "Permission" : "Request")
  }

  private func answer(_ request: WatchRequest, decision: Int, allow: Bool) {
    kept = request
    allowed = allow
    sent = wrist.answer(decision: decision, allow: allow)
  }

  @ViewBuilder
  private func answered(_ request: WatchRequest, outcome: Outcome?) -> some View {
    switch outcome {
    case .sent:
      VStack(spacing: 10) {
        Notice(symbol: "checkmark", color: allowed ? Palette.done : Palette.deny, title: allowed ? "Allowed" : "Denied", lines: [allowed ? "\(request.name) resumed the session." : "\(request.name) was told no."])
        if let agent = request.agent {
          NavigationLink(value: Route.agent(agent)) { Text("View session").font(Fonts.row).frame(maxWidth: .infinity, minHeight: 44) }
            .buttonStyle(.plain).background(Palette.card, in: Capsule()).foregroundStyle(Palette.text)
        }
      }
    case let .failed(problem):
      VStack(spacing: 10) {
        Notice(symbol: "exclamationmark", color: Palette.lost, title: "Not sent", lines: [problem])
        Pill(title: "Back to request", primary: false) { sent = nil }
      }
    default:
      ProgressView().frame(maxWidth: .infinity)
    }
  }
}

struct AgentView: View {
  @EnvironmentObject private var wrist: Wrist
  let id: Int

  var body: some View {
    let snapshot = wrist.snapshot
    ScrollView {
      if let agent = snapshot.agents.first(where: { $0.id == id }) {
        VStack(spacing: 8) {
          Text(agent.project.isEmpty ? snapshot.current?.name ?? "" : "\(agent.project) / \(snapshot.current?.name ?? "")").font(Fonts.line).foregroundStyle(Palette.muted).secret()
          Text(state(agent)).font(Fonts.big).foregroundStyle(Palette.agent(agent.state)).multilineTextAlignment(.center).secret()
          if let since = agent.since, agent.state == "needs" || agent.state == "working" {
            Text(Date(timeIntervalSince1970: since / 1000), style: .timer).font(Fonts.huge).foregroundStyle(Palette.text).monospacedDigit()
          }
          if let request = snapshot.requests.first(where: { $0.agent == agent.id }) {
            NavigationLink(value: Route.request(request.key)) { Text("View request").font(Fonts.row).frame(maxWidth: .infinity, minHeight: 44) }
              .buttonStyle(.plain).background(Palette.accent, in: Capsule()).foregroundStyle(Palette.accentInk)
          }
          if agent.talks {
            NavigationLink(value: Route.conversation(agent.id)) { Text("Conversation").font(Fonts.row).frame(maxWidth: .infinity, minHeight: 44) }
              .buttonStyle(.plain).background(Palette.card, in: Capsule()).foregroundStyle(Palette.text)
          }
          Pill(title: "Open on phone", primary: false) { wrist.open(agent: agent.id) }
        }
      } else {
        Notice(symbol: "xmark", color: Palette.muted, title: "Session ended", lines: ["This agent is no longer running."])
      }
    }
    .navigationTitle(snapshot.agents.first(where: { $0.id == id })?.name ?? "Agent")
  }

  private func state(_ agent: WatchAgent) -> String {
    switch agent.state {
    case "needs": return "Waiting for you"
    case "working": return agent.doing.isEmpty ? "Working" : agent.doing
    case "done": return "Done"
    case "lost": return "Ended"
    default: return "Idle"
    }
  }
}
