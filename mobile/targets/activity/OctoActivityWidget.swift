import ActivityKit
import SwiftUI
import WidgetKit

@main
struct OctoActivityBundle: WidgetBundle {
  var body: some Widget {
    OctoActivityWidget()
  }
}

enum Palette {
  static let accent = Color(red: 0x35 / 255, green: 0xfd / 255, blue: 0xdc / 255)
  static let waiting = Color(red: 0xf0 / 255, green: 0xd6 / 255, blue: 0x5a / 255)
  static let done = Color(red: 0x50 / 255, green: 0xd7 / 255, blue: 0x82 / 255)
  static let text = Color(red: 0xec / 255, green: 0xec / 255, blue: 0xf2 / 255)
  static let muted = Color(red: 0x9a / 255, green: 0x9a / 255, blue: 0xa8 / 255)
  static let lock = Color(red: 0x10 / 255, green: 0x14 / 255, blue: 0x14 / 255)
}

enum Shown {
  case working
  case waiting
  case done
  case stale

  init(_ state: OctoActivityAttributes.ContentState, stale: Bool) {
    switch state.phase {
    case "done": self = .done
    case "stale": self = .stale
    case _ where stale: self = .stale
    case "waiting": self = .waiting
    default: self = .working
    }
  }

  var tint: Color {
    switch self {
    case .working: Palette.accent
    case .waiting: Palette.waiting
    case .done: Palette.done
    case .stale: Palette.muted
    }
  }

  var title: String {
    switch self {
    case .working: "Working"
    case .waiting: "Waiting for your answer"
    case .done: "Task done"
    case .stale: "No update"
    }
  }

  var detail: String {
    switch self {
    case .working: "The agent is working on the task."
    case .waiting: "The agent asked for your decision."
    case .done: "The agent finished the task."
    case .stale: "Octo has not heard from this session."
    }
  }

  var headline: String {
    switch self {
    case .working: "Working"
    case .waiting: "Your answer is needed"
    case .done: "Task done"
    case .stale: "No update"
    }
  }

  var mark: String {
    self == .done ? "✓" : "↗"
  }
}

struct Ring: View {
  let tint: Color
  let size: CGFloat
  let line: CGFloat

  var body: some View {
    Circle()
      .strokeBorder(tint, lineWidth: line)
      .frame(width: size, height: size)
  }
}

struct Paused: View {
  var body: some View {
    ZStack {
      Ring(tint: Palette.waiting, size: 23, line: 2)
      Text("Ⅱ")
        .font(.system(size: 12, weight: .bold))
        .foregroundColor(Palette.waiting)
    }
  }
}

struct Elapsed: View {
  let state: OctoActivityAttributes.ContentState

  var body: some View {
    if let until = state.until {
      Text(Elapsed.format(until.timeIntervalSince(state.since)))
    } else {
      Text(state.since, style: .timer)
    }
  }

  static func format(_ interval: TimeInterval) -> String {
    let seconds = max(0, Int(interval))
    let (hours, minutes, rest) = (seconds / 3600, seconds / 60 % 60, seconds % 60)
    if hours > 0 {
      return String(format: "%d:%02d:%02d", hours, minutes, rest)
    }
    return String(format: "%02d:%02d", minutes, rest)
  }
}

struct Brand: View {
  let tint: Color
  let size: CGFloat
  let weight: Font.Weight

  var body: some View {
    HStack(spacing: 8) {
      Ring(tint: tint, size: 18, line: 3)
      Text("Octo")
        .font(.system(size: size, weight: weight))
        .foregroundColor(Palette.text)
    }
  }
}

struct LockScreen: View {
  let state: OctoActivityAttributes.ContentState
  let shown: Shown

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack {
        Brand(tint: shown.tint, size: 15, weight: .bold)
        Spacer()
        Elapsed(state: state)
          .font(.system(size: 13, weight: .medium, design: .monospaced))
          .foregroundColor(Palette.muted)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 80, alignment: .trailing)
      }
      HStack {
        Text(shown.headline)
          .font(.system(size: 19, weight: .semibold))
          .foregroundColor(shown.tint)
        Spacer()
        Text(shown.mark)
          .font(.system(size: 20, weight: .medium))
          .foregroundColor(Palette.text)
      }
    }
    .padding(.horizontal, 18)
    .padding(.vertical, 14)
  }
}

struct OctoActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: OctoActivityAttributes.self) { context in
      LockScreen(state: context.state, shown: Shown(context.state, stale: context.isStale))
        .activityBackgroundTint(Palette.lock)
        .activitySystemActionForegroundColor(Palette.text)
        .widgetURL(OctoActivityWidget.link(context.attributes))
    } dynamicIsland: { context in
      let shown = Shown(context.state, stale: context.isStale)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Brand(tint: shown.tint, size: 16, weight: .semibold)
            .padding(.leading, 6)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Elapsed(state: context.state)
            .font(.system(size: 13, weight: .semibold, design: .monospaced))
            .foregroundColor(shown.tint)
            .multilineTextAlignment(.trailing)
            .frame(maxWidth: 80, alignment: .trailing)
            .padding(.trailing, 6)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 4) {
            Text(shown.title)
              .font(.system(size: 21, weight: .bold))
              .foregroundColor(Palette.text)
            Text(shown.detail)
              .font(.system(size: 15, weight: .medium))
              .foregroundColor(Palette.muted)
            Link(destination: OctoActivityWidget.link(context.attributes)) {
              Text("Review in session ↗")
                .font(.system(size: 16, weight: .semibold))
                .foregroundColor(Palette.accent)
            }
            .padding(.top, 10)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 6)
        }
      } compactLeading: {
        Ring(tint: shown.tint, size: 19, line: 3)
      } compactTrailing: {
        Elapsed(state: context.state)
          .font(.system(size: 13, weight: .semibold, design: .monospaced))
          .foregroundColor(shown.tint)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 44, alignment: .trailing)
      } minimal: {
        if shown == .waiting {
          Paused()
        } else {
          Ring(tint: shown.tint, size: 19, line: 3)
        }
      }
      .widgetURL(OctoActivityWidget.link(context.attributes))
      .keylineTint(shown.tint)
    }
  }

  static func link(_ attributes: OctoActivityAttributes) -> URL {
    var parts = URLComponents()
    parts.scheme = "octo"
    parts.host = "agent"
    parts.queryItems = [
      URLQueryItem(name: "device", value: attributes.device),
      URLQueryItem(name: "agent", value: String(attributes.agent)),
    ]
    return parts.url!
  }
}
