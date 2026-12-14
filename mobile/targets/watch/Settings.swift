import SwiftUI

struct UsageView: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    let snapshot = wrist.snapshot
    List {
      if snapshot.usage.isEmpty {
        Text("No plan usage yet").font(Fonts.line).foregroundStyle(Palette.muted)
      }
      ForEach(snapshot.usage) { usage in
        Row(title: "\(usage.name) · \(Int(usage.used))%", line: Words.renews(usage.resetsAt), tint: Palette.muted) {
          Ring(value: usage.used / 100, color: usage.used >= 90 ? Palette.lost : Palette.accent, width: 3)
        }
      }
      if let window = snapshot.usage.first?.window {
        Text("\(window) window").font(Fonts.line).foregroundStyle(Palette.muted)
      }
      if snapshot.spend != nil {
        NavigationLink(value: Route.spend) { Text("Spend").font(Fonts.row) }
      }
    }
    .navigationTitle("Plan usage")
  }
}

struct SpendView: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    ScrollView {
      if let spend = wrist.snapshot.spend {
        let top = max(spend.days.max() ?? 0, 1)
        VStack(spacing: 6) {
          Text(Words.money(spend.total)).font(Fonts.huge).foregroundStyle(Palette.text)
          Text("Last 7 days").font(Fonts.line).foregroundStyle(Palette.muted)
          HStack(alignment: .bottom, spacing: 8) {
            ForEach(Array(spend.days.enumerated()), id: \.offset) { _, day in
              RoundedRectangle(cornerRadius: 4).fill(Palette.accent).frame(width: 12, height: max(4, 54 * day / top))
            }
          }
          .frame(height: 56, alignment: .bottom)
          Text(Words.range(spend.from, spend.to)).font(Fonts.line).foregroundStyle(Palette.muted)
        }
      } else {
        Text("No spend yet").font(Fonts.line).foregroundStyle(Palette.muted)
      }
    }
    .navigationTitle("Spend")
  }
}

struct SettingsView: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    let snapshot = wrist.snapshot
    List {
      NavigationLink(value: Route.focus) {
        Row(title: "Focus", line: snapshot.focused ? "Until \(Words.clock(snapshot.focusUntil ?? 0))" : "Off", tint: snapshot.focused ? Palette.accent : Palette.muted) { Image(systemName: "moon.fill").foregroundStyle(Palette.terminal) }
      }
      NavigationLink(value: Route.alerts) {
        Row(title: "Alerts", line: snapshot.quiet.isEmpty ? "All vibrate" : "\(snapshot.quiet.count) silent", tint: Palette.muted) { Image(systemName: "bell.fill").foregroundStyle(Palette.waiting) }
      }
      NavigationLink(value: Route.privacy) {
        Row(title: "Privacy", line: "Previews", tint: Palette.muted) { Image(systemName: "eye.slash.fill").foregroundStyle(Palette.muted) }
      }
      NavigationLink(value: Route.computers) {
        Row(title: "Computer", line: snapshot.current?.name ?? "None", tint: Palette.muted) { Image(systemName: "desktopcomputer").foregroundStyle(Palette.accent) }
      }
    }
    .navigationTitle("Settings")
  }
}

struct FocusView: View {
  @EnvironmentObject private var wrist: Wrist
  @State private var sent: String?
  static let hours = [1, 2, 4]

  var body: some View {
    let snapshot = wrist.snapshot
    ScrollView {
      VStack(spacing: 8) {
        if snapshot.focused, let until = snapshot.focusUntil {
          ZStack {
            Ring(value: 1, color: Palette.terminal, width: 5)
            Image(systemName: "moon.fill").font(Fonts.big).foregroundStyle(Palette.terminal)
          }
          .frame(width: 56, height: 56)
          Text(Words.clock(until)).font(Fonts.huge).foregroundStyle(Palette.text)
          Text("Requests still reach you.").font(Fonts.line).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
          Pill(title: "End") { sent = wrist.focus(until: nil) }.disabled(!snapshot.live || wrist.outcome(sent) == .waiting)
        } else {
          Text("Fewer alerts on your wrist. Requests still reach you.").font(Fonts.line).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
          ForEach(FocusView.hours, id: \.self) { hours in
            Pill(title: "For \(hours) h", primary: hours == 1) { sent = wrist.focus(until: Date().addingTimeInterval(Double(hours) * 3600)) }
              .disabled(!snapshot.live || wrist.outcome(sent) == .waiting)
          }
        }
        if case let .failed(problem) = wrist.outcome(sent) {
          Text(problem).font(Fonts.line).foregroundStyle(Palette.lost)
        }
      }
    }
    .navigationTitle("Focus")
  }
}

struct AlertsView: View {
  @EnvironmentObject private var wrist: Wrist
  @State private var sent: String?

  var body: some View {
    let snapshot = wrist.snapshot
    List {
      ForEach(AlertKind.allCases) { kind in
        let quiet = snapshot.quiet.contains(kind.rawValue)
        Button {
          sent = wrist.quiet(kind, !quiet)
        } label: {
          Row(title: kind.title, line: quiet ? "Silent" : "Vibrate", tint: quiet ? Palette.muted : Palette.accent) {
            Ring(value: quiet ? 0 : 1, color: Palette.accent, width: 3)
          }
        }
        .disabled(!snapshot.live || wrist.outcome(sent) == .waiting)
      }
      if case let .failed(problem) = wrist.outcome(sent) {
        Text(problem).font(Fonts.line).foregroundStyle(Palette.lost)
      }
    }
    .navigationTitle("Alerts")
  }
}

struct PrivacyView: View {
  static let key = "hidePreviews"
  @AppStorage(PrivacyView.key) private var hide = true

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        Text("Hide previews").font(Fonts.big).foregroundStyle(Palette.text)
        Text("Show only the state when locked.").font(Fonts.line).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
        Pill(title: hide ? "✓  On" : "Off", primary: hide) { hide.toggle() }
      }
    }
    .navigationTitle("Privacy")
  }
}

struct ComputersView: View {
  @EnvironmentObject private var wrist: Wrist

  var body: some View {
    let snapshot = wrist.snapshot
    List {
      ForEach(snapshot.devices) { device in
        Button {
          wrist.select(device.id)
        } label: {
          Row(title: device.name, line: phase(device, chosen: device.id == snapshot.device), tint: device.phase == "live" ? Palette.accent : Palette.muted) {
            Ring(value: device.id == snapshot.device ? 1 : 0.35, color: device.phase == "live" ? Palette.accent : Palette.muted, width: 3)
          }
        }
      }
      Text(snapshot.devices.count == 1 ? "1 device" : "\(snapshot.devices.count) devices").font(Fonts.line).foregroundStyle(Palette.muted)
    }
    .navigationTitle("Computer")
  }

  private func phase(_ device: WatchDevice, chosen: Bool) -> String {
    switch device.phase {
    case "live": return chosen ? "Connected" : "Available"
    case "connecting": return "Connecting"
    default: return "Offline"
    }
  }
}

struct RequestNotificationView: View {
  let title: String
  let date: Date

  var body: some View {
    VStack(spacing: 6) {
      Image(systemName: "cpu").font(Fonts.big).foregroundStyle(Palette.waiting)
      Text(title).font(Fonts.big).foregroundStyle(Palette.text).multilineTextAlignment(.center)
      Text("Needs you").font(Fonts.row).foregroundStyle(Palette.waiting)
      Text(Words.ago(date.timeIntervalSince1970 * 1000)).font(Fonts.line).foregroundStyle(Palette.muted)
    }
  }
}
