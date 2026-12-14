import ActivityKit
import Foundation

public struct OctoActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var phase: String
    public var since: Date
    public var until: Date?

    public init(phase: String, since: Date, until: Date?) {
      self.phase = phase
      self.since = since
      self.until = until
    }
  }

  public var device: String
  public var agent: Int

  public init(device: String, agent: Int) {
    self.device = device
    self.agent = agent
  }
}
