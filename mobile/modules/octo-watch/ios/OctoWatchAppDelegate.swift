import ExpoModulesCore
import UIKit

public class OctoWatchAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    WatchLink.shared.activate()
    return true
  }
}
