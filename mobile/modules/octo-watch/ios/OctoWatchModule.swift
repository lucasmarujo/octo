import ExpoModulesCore

public class OctoWatchModule: Module {
  private static let ask = "ask"

  public func definition() -> ModuleDefinition {
    Name("OctoWatch")

    Events(OctoWatchModule.ask)

    OnStartObserving {
      WatchLink.shared.listen { [weak self] text in
        self?.sendEvent(OctoWatchModule.ask, ["text": text])
      }
    }

    OnStopObserving {
      WatchLink.shared.listen(nil)
    }

    Function("publish") { (text: String) in
      WatchLink.shared.publish(text)
    }

    Function("send") { (text: String) in
      WatchLink.shared.send(text)
    }

    Function("drain") { () -> [String] in
      WatchLink.shared.drain()
    }
  }
}
