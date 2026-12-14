import ExpoModulesCore
import UIKit

public class OctoActivityAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    guard let pushed = Pushed(userInfo) else {
      completionHandler(.noData)
      return
    }
    Task {
      let changed = await Activities.apply(pushed)
      completionHandler(changed ? .newData : .noData)
    }
  }
}
