import Foundation
import WatchConnectivity
import WidgetKit

enum Outcome: Equatable {
  case waiting
  case sent
  case failed(String)
}

@MainActor
final class Wrist: NSObject, ObservableObject {
  static let shared = Wrist()
  static let savedKey = "snapshot"
  static let askKey = "ask"
  static let snapshotKey = "snapshot"
  static let newsKey = "news"
  static let replyTimeout: TimeInterval = 20

  @Published private(set) var snapshot: WatchSnapshot = .empty
  @Published private(set) var synced: Date?
  @Published private(set) var reachable = false
  @Published private(set) var outcomes: [String: Outcome] = [:]
  @Published private(set) var said: [Int: String?] = [:]
  @Published var linking = false

  private let decoder = JSONDecoder()
  private let encoder = JSONEncoder()

  override init() {
    super.init()
    if let data = UserDefaults.standard.data(forKey: Wrist.savedKey), let saved = try? decoder.decode(WatchSnapshot.self, from: data) {
      snapshot = saved
      synced = saved.at > 0 ? Date(timeIntervalSince1970: saved.at / 1000) : nil
    }
  }

  func start() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    session.delegate = self
    session.activate()
  }

  func link() {
    linking = true
    ask(["type": "link"])
  }

  func refresh() {
    ask(["type": "refresh"])
  }

  func select(_ device: String) {
    ask(["type": "select", "device": device])
  }

  func open(agent: Int?) {
    guard let device = snapshot.device else { return }
    ask(["type": "open", "device": device, "agent": agent.map { $0 as Any } ?? NSNull()])
  }

  func conversation(agent: Int) {
    guard let device = snapshot.device else { return }
    said[agent] = nil
    ask(["type": "conversation", "device": device, "agent": agent])
  }

  @discardableResult
  func answer(decision: Int, allow: Bool) -> String? {
    act(["type": "answer", "decision": decision, "allow": allow])
  }

  @discardableResult
  func run(bot: Int) -> String? {
    act(["type": "runBot", "bot": bot])
  }

  @discardableResult
  func say(agent: WatchAgent, text: String) -> String? {
    act(["type": "say", "agent": agent.id, "session": agent.session, "text": text])
  }

  @discardableResult
  func tellOcto(_ text: String) -> String? {
    act(["type": "tellOcto", "text": text])
  }

  @discardableResult
  func focus(until: Date?) -> String? {
    act(["type": "focus", "until": until.map { Int64(($0.timeIntervalSince1970 * 1000).rounded()) as Any } ?? NSNull()])
  }

  @discardableResult
  func quiet(_ kind: AlertKind, _ quiet: Bool) -> String? {
    act(["type": "quiet", "kind": kind.rawValue, "quiet": quiet])
  }

  func outcome(_ id: String?) -> Outcome? {
    id.flatMap { outcomes[$0] }
  }

  private func act(_ fields: [String: Any]) -> String? {
    guard let device = snapshot.device else { return nil }
    let id = UUID().uuidString
    outcomes[id] = .waiting
    ask(fields.merging(["id": id, "device": device]) { $1 })
    DispatchQueue.main.asyncAfter(deadline: .now() + Wrist.replyTimeout) { [weak self] in
      guard let self, self.outcomes[id] == .waiting else { return }
      self.outcomes[id] = .failed("Your phone did not answer.")
    }
    return id
  }

  private func ask(_ fields: [String: Any]) {
    guard WCSession.isSupported(), let data = try? JSONSerialization.data(withJSONObject: fields), let text = String(data: data, encoding: .utf8) else { return }
    let session = WCSession.default
    guard session.activationState == .activated else { return }
    let payload = [Wrist.askKey: text]
    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil) { _ in
        session.transferUserInfo(payload)
      }
    } else {
      session.transferUserInfo(payload)
    }
  }

  fileprivate func receive(_ payload: [String: Any]) {
    if let text = payload[Wrist.snapshotKey] as? String, let data = text.data(using: .utf8), let next = try? decoder.decode(WatchSnapshot.self, from: data) {
      accept(next, data: data)
    }
    if let text = payload[Wrist.newsKey] as? String, let data = text.data(using: .utf8), let news = try? decoder.decode(WatchNews.self, from: data) {
      hear(news)
    }
  }

  fileprivate func reach(_ reachable: Bool) {
    self.reachable = reachable
  }

  private func accept(_ next: WatchSnapshot, data: Data) {
    if next.at < snapshot.at { return }
    if next.linked { linking = false }
    let glanceChanged = Glance(next) != Glance(snapshot)
    snapshot = next
    synced = Date(timeIntervalSince1970: next.at / 1000)
    UserDefaults.standard.set(data, forKey: Wrist.savedKey)
    guard glanceChanged, let glance = try? encoder.encode(Glance(next)) else { return }
    Shelf.write(glance, key: Shelf.glanceKey)
    WidgetCenter.shared.reloadAllTimelines()
  }

  private func hear(_ news: WatchNews) {
    switch news {
    case let .done(id, ok, problem):
      outcomes[id] = ok ? .sent : .failed(problem ?? "Something went wrong.")
    case let .conversation(device, agent, text):
      if device == snapshot.device { said[agent] = .some(text) }
    }
  }
}

extension Wrist: WCSessionDelegate {
  nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    let context = session.receivedApplicationContext
    let reachable = session.isReachable
    Task { @MainActor in
      self.reach(reachable)
      self.receive(context)
      self.refresh()
    }
  }

  nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
    let reachable = session.isReachable
    Task { @MainActor in self.reach(reachable) }
  }

  nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    let payload = applicationContext
    Task { @MainActor in self.receive(payload) }
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    let payload = message
    Task { @MainActor in self.receive(payload) }
  }

  nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    let payload = userInfo
    Task { @MainActor in self.receive(payload) }
  }
}
