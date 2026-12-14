import SwiftUI

enum Palette {
  static let card = Color(hex: 0x1E1E21)
  static let text = Color(hex: 0xF8F8FB)
  static let muted = Color(hex: 0xADADB8)
  static let accent = Color(hex: 0x35FDDC)
  static let accentInk = Color(hex: 0x071913)
  static let waiting = Color(hex: 0xF0D65A)
  static let done = Color(hex: 0x50D782)
  static let lost = Color(hex: 0xFF6673)
  static let deny = Color(hex: 0xFF8792)
  static let terminal = Color(hex: 0xB4ACFF)
  static let track = Color(hex: 0x2C2C31)

  static func agent(_ state: String) -> Color {
    switch state {
    case "needs": return waiting
    case "working": return accent
    case "done": return done
    case "lost": return lost
    default: return muted
    }
  }

  static func bot(_ state: String) -> Color {
    switch state {
    case "needs": return waiting
    case "running": return accent
    default: return muted
    }
  }

  static func run(_ result: String) -> Color {
    switch result {
    case "passed", "done": return done
    case "failed": return lost
    case "running": return accent
    default: return muted
    }
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
  }

  init(css: String) {
    let digits = css.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    self.init(hex: UInt32(digits, radix: 16) ?? 0xADADB8)
  }
}

enum Fonts {
  static let title = Font.system(size: 15, weight: .semibold)
  static let row = Font.system(size: 14, weight: .semibold)
  static let line = Font.system(size: 12, weight: .medium)
  static let big = Font.system(size: 17, weight: .semibold)
  static let huge = Font.system(size: 30, weight: .semibold)
}

struct Ring: View {
  let value: Double
  let color: Color
  var width: CGFloat = 4

  var body: some View {
    ZStack {
      Circle().stroke(Palette.track, lineWidth: width)
      Circle().trim(from: 0, to: max(0, min(1, value))).stroke(color, style: StrokeStyle(lineWidth: width, lineCap: .round)).rotationEffect(.degrees(-90))
    }
  }
}

struct Mark: View {
  let symbol: String
  let color: Color
  var size: CGFloat = 46

  var body: some View {
    ZStack {
      Ring(value: 1, color: color, width: 3)
      Image(systemName: symbol).font(.system(size: size * 0.4, weight: .bold)).foregroundStyle(color)
    }
    .frame(width: size, height: size)
  }
}

struct Row<Leading: View>: View {
  let title: String
  let line: String
  let tint: Color
  @ViewBuilder let leading: Leading

  var body: some View {
    HStack(spacing: 10) {
      leading.frame(width: 26, height: 26)
      VStack(alignment: .leading, spacing: 1) {
        Text(title).font(Fonts.row).foregroundStyle(Palette.text).lineLimit(1)
        Text(line).font(Fonts.line).foregroundStyle(tint).lineLimit(1)
      }
      Spacer(minLength: 0)
    }
    .padding(.vertical, 6)
  }
}

struct Pill: View {
  let title: String
  var primary = true
  var tint: Color? = nil
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Text(title).font(Fonts.row).frame(maxWidth: .infinity, minHeight: 44)
    }
    .buttonStyle(.plain)
    .background(primary ? Palette.accent : Palette.card, in: Capsule())
    .foregroundStyle(tint ?? (primary ? Palette.accentInk : Palette.text))
  }
}

struct Notice: View {
  let symbol: String
  let color: Color
  let title: String
  let lines: [String]

  var body: some View {
    VStack(spacing: 6) {
      Mark(symbol: symbol, color: color)
      Text(title).font(Fonts.big).foregroundStyle(Palette.text).multilineTextAlignment(.center)
      ForEach(lines, id: \.self) { line in
        Text(line).font(Fonts.line).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
      }
    }
    .frame(maxWidth: .infinity)
  }
}

enum Words {
  static func ago(_ millis: Double?, now: Date = Date()) -> String {
    guard let millis else { return "" }
    let seconds = max(0, now.timeIntervalSince1970 - millis / 1000)
    if seconds < 60 { return "just now" }
    let minutes = Int(seconds / 60)
    if minutes < 60 { return minutes == 1 ? "1 min ago" : "\(minutes) min ago" }
    let hours = minutes / 60
    return hours == 1 ? "1 h ago" : "\(hours) h ago"
  }

  static func clock(_ millis: Double) -> String {
    Date(timeIntervalSince1970: millis / 1000).formatted(date: .omitted, time: .shortened)
  }

  static func next(_ millis: Double?) -> String {
    guard let millis else { return "Manual" }
    let date = Date(timeIntervalSince1970: millis / 1000)
    let time = date.formatted(date: .omitted, time: .shortened)
    if Calendar.current.isDateInToday(date) { return "At \(time)" }
    if Calendar.current.isDateInTomorrow(date) { return "Tomorrow, \(time)" }
    return date.formatted(.dateTime.weekday(.abbreviated).hour().minute())
  }

  static func duration(_ millis: Double?) -> String {
    guard let millis else { return "" }
    let seconds = Int(millis / 1000)
    if seconds < 60 { return "\(seconds) s" }
    return "\(seconds / 60) min \(seconds % 60) s"
  }

  static func renews(_ millis: Double?) -> String {
    guard let millis else { return "No reset time" }
    let hours = max(0, (millis / 1000 - Date().timeIntervalSince1970) / 3600)
    if hours < 1 { return "Renews in \(max(1, Int(hours * 60))) min" }
    return "Renews in \(Int(hours.rounded())) h"
  }

  static func money(_ micro: Double) -> String {
    (micro / 1_000_000).formatted(.currency(code: "USD"))
  }

  static func range(_ from: String, _ to: String) -> String {
    let reader = DateFormatter()
    reader.dateFormat = "yyyy-MM-dd"
    reader.timeZone = TimeZone(identifier: "UTC")
    guard let start = reader.date(from: from), let end = reader.date(from: to) else { return "\(from) – \(to)" }
    var day = Date.FormatStyle.dateTime.day().month(.abbreviated)
    day.timeZone = reader.timeZone
    return "\(start.formatted(day)) – \(end.formatted(day))"
  }

  static func requests(_ count: Int) -> String {
    count == 1 ? "1 request" : "\(count) requests"
  }

  static func agentLine(_ agent: WatchAgent) -> String {
    let state: String
    switch agent.state {
    case "needs": state = "Waiting for you"
    case "working": state = agent.doing.isEmpty ? "Working" : agent.doing
    case "done": state = "Done"
    case "lost": state = "Ended"
    default: state = "Idle"
    }
    return agent.project.isEmpty ? state : "\(state) · \(agent.project)"
  }

  static func botLine(_ bot: WatchBot) -> String {
    switch bot.state {
    case "needs": return "Waiting for you"
    case "running": return "Running"
    case "paused": return "Paused"
    default: return next(bot.next)
    }
  }
}
