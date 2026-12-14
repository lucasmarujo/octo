import SwiftUI
import UserNotifications
import WatchKit

@main
struct OctoWatchApp: App {
  @WKApplicationDelegateAdaptor private var delegate: WatchDelegate
  @StateObject private var wrist = Wrist.shared
  @StateObject private var router = Router.shared

  var body: some Scene {
    WindowGroup {
      RootView().environmentObject(wrist).environmentObject(router).tint(Palette.accent)
    }
    WKNotificationScene(controller: RequestNotificationController.self, category: Alerts.requestCategory)
  }
}

enum Alerts {
  static let requestCategory = "request"
  static let viewAction = "view"
}

final class WatchDelegate: NSObject, WKApplicationDelegate, UNUserNotificationCenterDelegate {
  func applicationDidFinishLaunching() {
    let view = UNNotificationAction(identifier: Alerts.viewAction, title: "View request", options: [.foreground])
    let center = UNUserNotificationCenter.current()
    center.setNotificationCategories([UNNotificationCategory(identifier: Alerts.requestCategory, actions: [view], intentIdentifiers: [])])
    center.delegate = self
    Task { @MainActor in Wrist.shared.start() }
  }

  func applicationDidBecomeActive() {
    Task { @MainActor in Wrist.shared.refresh() }
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
    guard response.notification.request.content.categoryIdentifier == Alerts.requestCategory else { return }
    await MainActor.run { Router.shared.path = [.queue] }
  }
}
