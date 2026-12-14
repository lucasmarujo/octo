import SwiftUI
import UserNotifications
import WatchKit

final class RequestNotificationController: WKUserNotificationHostingController<RequestNotificationView> {
  private var title = "Octo"
  private var date = Date()

  override var body: RequestNotificationView {
    RequestNotificationView(title: title, date: date)
  }

  override func didReceive(_ notification: UNNotification) {
    title = notification.request.content.title
    date = notification.date
  }
}
