import Security
import SwiftUI
import WidgetKit

struct Glance: Decodable {
  let linked: Bool
  let live: Bool
  let needs: Int
  let working: Int
  let agents: Int
  let bots: Int
  let first: String?
  let focusUntil: Double?

  static let none = Glance(linked: false, live: false, needs: 0, working: 0, agents: 0, bots: 0, first: nil, focusUntil: nil)

  static func read() -> Glance {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "dev.marujo.octo.watch", kSecAttrAccount as String: "glance",
      kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    var found: AnyObject?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return .none }
    return (try? JSONDecoder().decode(Glance.self, from: data)) ?? .none
  }

  var line: String {
    if !linked { return "Octo · Not linked" }
    if needs > 0 { return needs == 1 ? "Octo · 1 request" : "Octo · \(needs) requests" }
    return working > 0 ? "Octo · \(working) working" : "Octo · All clear"
  }
}

struct GlanceEntry: TimelineEntry {
  let date: Date
  let glance: Glance
  var relevance: TimelineEntryRelevance? { TimelineEntryRelevance(score: glance.needs > 0 ? 100 : 1) }
}

struct GlanceProvider: TimelineProvider {
  static let refresh: TimeInterval = 15 * 60

  func placeholder(in context: Context) -> GlanceEntry {
    GlanceEntry(date: Date(), glance: Glance(linked: true, live: true, needs: 1, working: 2, agents: 3, bots: 3, first: "Codex", focusUntil: nil))
  }

  func getSnapshot(in context: Context, completion: @escaping (GlanceEntry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : GlanceEntry(date: Date(), glance: Glance.read()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<GlanceEntry>) -> Void) {
    let now = Date()
    completion(Timeline(entries: [GlanceEntry(date: now, glance: Glance.read())], policy: .after(now.addingTimeInterval(GlanceProvider.refresh))))
  }
}

enum Tint {
  static let accent = Color(red: 0x35 / 255, green: 0xFD / 255, blue: 0xDC / 255)
  static let waiting = Color(red: 0xF0 / 255, green: 0xD6 / 255, blue: 0x5A / 255)
  static let muted = Color(red: 0xAD / 255, green: 0xAD / 255, blue: 0xB8 / 255)
}

struct QueueView: View {
  @Environment(\.widgetFamily) private var family
  let glance: Glance

  var body: some View {
    switch family {
    case .accessoryInline:
      Text(glance.line)
    case .accessoryRectangular:
      VStack(alignment: .leading, spacing: 1) {
        Text("Octo").font(.headline).foregroundStyle(Tint.accent)
        Text(glance.needs == 1 ? "1 request pending" : "\(glance.needs) requests pending").foregroundStyle(glance.needs > 0 ? Tint.waiting : Tint.muted)
        Text(glance.working == 1 ? "1 agent working" : "\(glance.working) agents working").foregroundStyle(Tint.muted)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    case .accessoryCorner:
      Text("\(glance.needs)").font(.title3).foregroundStyle(glance.needs > 0 ? Tint.waiting : Tint.muted)
        .widgetLabel(glance.needs > 0 ? "Requests" : "Octo")
    default:
      Gauge(value: glance.needs > 0 ? 1 : 0) {
        Text("Octo")
      } currentValueLabel: {
        Text(glance.linked ? "\(glance.needs)" : "O")
      }
      .gaugeStyle(.accessoryCircularCapacity)
      .tint(glance.needs > 0 ? Tint.waiting : Tint.accent)
    }
  }
}

struct AgentsView: View {
  let glance: Glance

  var body: some View {
    Gauge(value: Double(glance.working), in: 0...Double(max(glance.agents, 1))) {
      Text("Agents")
    } currentValueLabel: {
      Text("\(glance.agents)")
    }
    .gaugeStyle(.accessoryCircularCapacity)
    .tint(Tint.accent)
  }
}

struct OctoView: View {
  let glance: Glance

  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      Text("O").font(.system(size: 22, weight: .bold, design: .rounded)).foregroundStyle(glance.live ? Tint.accent : Tint.muted)
    }
  }
}

struct QueueComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "queue", provider: GlanceProvider()) { entry in
      QueueView(glance: entry.glance).containerBackground(.black, for: .widget)
    }
    .configurationDisplayName("Octo queue")
    .description("Requests that need you.")
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular])
  }
}

struct AgentsComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "agents", provider: GlanceProvider()) { entry in
      AgentsView(glance: entry.glance).containerBackground(.black, for: .widget)
    }
    .configurationDisplayName("Agents")
    .description("Agents running on your computer.")
    .supportedFamilies([.accessoryCircular])
  }
}

struct OctoComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "octo", provider: GlanceProvider()) { entry in
      OctoView(glance: entry.glance).containerBackground(.black, for: .widget)
    }
    .configurationDisplayName("Octo")
    .description("Open Octo.")
    .supportedFamilies([.accessoryCircular])
  }
}

@main
struct OctoComplications: WidgetBundle {
  var body: some Widget {
    QueueComplication()
    AgentsComplication()
    OctoComplication()
  }
}
