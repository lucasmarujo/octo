import Foundation

struct WatchDevice: Codable, Identifiable, Equatable {
  let id: String
  let name: String
  let phase: String
}

struct WatchAgent: Codable, Identifiable, Equatable {
  let id: Int
  let name: String
  let kind: String
  let state: String
  let project: String
  let doing: String
  let session: String
  let since: Double?
  let talks: Bool
}

struct WatchRequest: Codable, Identifiable, Equatable {
  let key: String
  let kind: String
  let decision: Int?
  let agent: Int?
  let bot: Int?
  let name: String
  let agentKind: String
  let project: String
  let question: String
  let detail: String
  let since: Double
  let onWatch: Bool
  let note: String

  var id: String { key }
}

struct WatchRun: Codable, Equatable {
  let result: String
  let text: String
  let duration: Double?
  let at: Double
}

struct WatchBot: Codable, Identifiable, Equatable {
  let id: Int
  let name: String
  let color: String
  let state: String
  let project: String
  let next: Double?
  let last: WatchRun?
}

struct WatchUsage: Codable, Identifiable, Equatable {
  let kind: String
  let name: String
  let window: String
  let used: Double
  let resetsAt: Double?

  var id: String { kind }
}

struct WatchSpend: Codable, Equatable {
  let total: Double
  let from: String
  let to: String
  let days: [Double]
}

struct WatchOcto: Codable, Equatable {
  let online: Bool
  let enabled: Bool
  let thinking: Bool
  let said: String?
}

struct WatchCounts: Codable, Equatable {
  let agents: Int
  let working: Int
  let needs: Int
  let bots: Int
}

struct WatchSnapshot: Codable, Equatable {
  let v: Int
  let at: Double
  let linked: Bool
  let device: String?
  let devices: [WatchDevice]
  let agents: [WatchAgent]
  let requests: [WatchRequest]
  let bots: [WatchBot]
  let usage: [WatchUsage]
  let spend: WatchSpend?
  let octo: WatchOcto?
  let focusUntil: Double?
  let focused: Bool
  let quiet: [String]
  let counts: WatchCounts

  static let empty = WatchSnapshot(
    v: 1, at: 0, linked: false, device: nil, devices: [], agents: [], requests: [], bots: [], usage: [], spend: nil, octo: nil,
    focusUntil: nil, focused: false, quiet: [], counts: WatchCounts(agents: 0, working: 0, needs: 0, bots: 0))

  var current: WatchDevice? { devices.first { $0.id == device } }
  var live: Bool { current?.phase == "live" }
  var waiting: Int { requests.count }
}

enum WatchNews: Decodable {
  case done(id: String, ok: Bool, problem: String?)
  case conversation(device: String, agent: Int, text: String?)

  private enum Keys: String, CodingKey { case type, id, ok, problem, device, agent, text }

  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: Keys.self)
    switch try values.decode(String.self, forKey: .type) {
    case "done":
      self = .done(id: try values.decode(String.self, forKey: .id), ok: try values.decode(Bool.self, forKey: .ok), problem: try values.decodeIfPresent(String.self, forKey: .problem))
    case "conversation":
      self = .conversation(device: try values.decode(String.self, forKey: .device), agent: try values.decode(Int.self, forKey: .agent), text: try values.decodeIfPresent(String.self, forKey: .text))
    default:
      throw DecodingError.dataCorruptedError(forKey: .type, in: values, debugDescription: "unknown news")
    }
  }
}

enum AlertKind: String, CaseIterable, Identifiable {
  case requests, finished, failures

  var id: String { rawValue }

  var title: String {
    switch self {
    case .requests: return "Requests"
    case .finished: return "Finished"
    case .failures: return "Failures"
    }
  }
}

struct Glance: Codable, Equatable {
  let linked: Bool
  let live: Bool
  let needs: Int
  let working: Int
  let agents: Int
  let bots: Int
  let first: String?
  let focusUntil: Double?

  init(_ snapshot: WatchSnapshot) {
    linked = snapshot.linked
    live = snapshot.live
    needs = snapshot.requests.count
    working = snapshot.counts.working
    agents = snapshot.counts.agents
    bots = snapshot.counts.bots
    first = snapshot.requests.first?.name
    focusUntil = snapshot.focused ? snapshot.focusUntil : nil
  }
}
