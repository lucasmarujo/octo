import ActivityKit
import Foundation

enum Activities {
  static let done = "done"
  static let waiting = "waiting"
  static let staleAfter: TimeInterval = 60 * 60
  static let doneShownFor: UInt64 = 8_000_000_000
  static let keptOnLockScreen: TimeInterval = 2 * 60

  static func enabled() -> Bool {
    ActivityAuthorizationInfo().areActivitiesEnabled
  }

  static func list() -> [[String: Any]] {
    Activity<OctoActivityAttributes>.activities
      .filter { $0.activityState == .active }
      .map { activity -> [String: Any] in
        let state = activity.content.state
        var found: [String: Any] = [
          "id": activity.id,
          "device": activity.attributes.device,
          "agent": activity.attributes.agent,
          "phase": state.phase,
          "since": milliseconds(state.since),
        ]
        if let until = state.until {
          found["until"] = milliseconds(until)
        }
        return found
      }
  }

  static func start(device: String, agent: Int, state: OctoActivityAttributes.ContentState) -> String? {
    guard enabled() else { return nil }
    let attributes = OctoActivityAttributes(device: device, agent: agent)
    return try? Activity<OctoActivityAttributes>.request(attributes: attributes, content: content(state), pushType: nil).id
  }

  static func update(id: String, state: OctoActivityAttributes.ContentState) async {
    await find(id)?.update(content(state))
  }

  static func end(id: String, state: OctoActivityAttributes.ContentState, linger: Bool) async {
    guard let activity = find(id) else { return }
    await finish(activity, state: state, linger: linger)
  }

  static func apply(_ pushed: Pushed) async -> Bool {
    let found = Activity<OctoActivityAttributes>.activities.first { activity in
      activity.activityState == .active && activity.attributes.device == pushed.device
        && activity.attributes.agent == pushed.agent
    }
    guard let activity = found else { return false }
    let since = activity.content.state.since
    if pushed.state == done {
      await finish(activity, state: .init(phase: done, since: since, until: Date()), linger: true)
    } else {
      await activity.update(content(.init(phase: pushed.state, since: since, until: nil)))
    }
    return true
  }

  static func state(phase: String, since: Double, until: Double?) -> OctoActivityAttributes.ContentState {
    .init(phase: phase, since: date(since), until: until.map(date))
  }

  private static func finish(
    _ activity: Activity<OctoActivityAttributes>,
    state: OctoActivityAttributes.ContentState,
    linger: Bool
  ) async {
    guard linger else {
      await activity.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: .immediate)
      return
    }
    await activity.update(ActivityContent(state: state, staleDate: nil))
    try? await Task.sleep(nanoseconds: doneShownFor)
    let gone = Date().addingTimeInterval(keptOnLockScreen)
    await activity.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: .after(gone))
  }

  private static func content(_ state: OctoActivityAttributes.ContentState) -> ActivityContent<OctoActivityAttributes.ContentState> {
    ActivityContent(state: state, staleDate: Date().addingTimeInterval(staleAfter))
  }

  private static func find(_ id: String) -> Activity<OctoActivityAttributes>? {
    Activity<OctoActivityAttributes>.activities.first { $0.id == id }
  }

  private static func milliseconds(_ date: Date) -> Double {
    (date.timeIntervalSince1970 * 1000).rounded()
  }

  private static func date(_ milliseconds: Double) -> Date {
    Date(timeIntervalSince1970: milliseconds / 1000)
  }
}

struct Pushed {
  let device: String
  let agent: Int
  let state: String

  init?(_ userInfo: [AnyHashable: Any]) {
    guard let body = userInfo["body"] as? [String: Any],
      let device = body["device"] as? String,
      let agent = (body["agent"] as? NSNumber)?.intValue,
      let state = body["state"] as? String,
      state == Activities.waiting || state == Activities.done
    else { return nil }
    self.device = device
    self.agent = agent
    self.state = state
  }
}
