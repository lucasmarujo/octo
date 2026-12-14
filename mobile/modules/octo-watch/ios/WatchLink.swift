import Foundation
import WatchConnectivity

final class WatchLink: NSObject, WCSessionDelegate {
  static let shared = WatchLink()
  static let snapshotKey = "snapshot"
  static let newsKey = "news"
  static let askKey = "ask"
  private static let inboxLimit = 32

  private let lock = NSLock()
  private var inbox: [String] = []
  private var listener: ((String) -> Void)?
  private var pending: String?

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    if session.delegate == nil {
      session.delegate = self
    }
    session.activate()
  }

  func listen(_ listener: ((String) -> Void)?) {
    lock.lock()
    self.listener = listener
    lock.unlock()
  }

  func drain() -> [String] {
    lock.lock()
    defer { lock.unlock() }
    let items = inbox
    inbox = []
    return items
  }

  func publish(_ text: String) {
    lock.lock()
    pending = text
    lock.unlock()
    flush()
  }

  func send(_ text: String) {
    guard ready() else { return }
    let session = WCSession.default
    let payload: [String: Any] = [WatchLink.newsKey: text]
    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil) { _ in
        session.transferUserInfo(payload)
      }
    } else {
      session.transferUserInfo(payload)
    }
  }

  private func ready() -> Bool {
    guard WCSession.isSupported() else { return false }
    let session = WCSession.default
    return session.activationState == .activated && session.isPaired && session.isWatchAppInstalled
  }

  private func flush() {
    guard ready() else { return }
    lock.lock()
    let text = pending
    lock.unlock()
    guard let text else { return }
    do {
      try WCSession.default.updateApplicationContext([WatchLink.snapshotKey: text])
      lock.lock()
      if pending == text {
        pending = nil
      }
      lock.unlock()
    } catch {
      return
    }
  }

  private func receive(_ payload: [String: Any]) {
    guard let text = payload[WatchLink.askKey] as? String else { return }
    lock.lock()
    let listener = self.listener
    if listener == nil {
      inbox.append(text)
      if inbox.count > WatchLink.inboxLimit {
        inbox.removeFirst(inbox.count - WatchLink.inboxLimit)
      }
    }
    lock.unlock()
    listener?(text)
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    flush()
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    flush()
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    receive(message)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    receive(message)
    replyHandler([:])
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    receive(userInfo)
  }
}
