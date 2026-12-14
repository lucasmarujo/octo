import ExpoModulesCore

public class OctoActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OctoActivity")

    Function("enabled") { () -> Bool in
      Activities.enabled()
    }

    Function("list") { () -> [[String: Any]] in
      Activities.list()
    }

    Function("start") { (device: String, agent: Int, phase: String, since: Double, until: Double?) -> String? in
      Activities.start(device: device, agent: agent, state: Activities.state(phase: phase, since: since, until: until))
    }

    AsyncFunction("update") { (id: String, phase: String, since: Double, until: Double?) in
      await Activities.update(id: id, state: Activities.state(phase: phase, since: since, until: until))
    }

    AsyncFunction("end") { (id: String, phase: String, since: Double, until: Double?, linger: Bool) in
      await Activities.end(id: id, state: Activities.state(phase: phase, since: since, until: until), linger: linger)
    }
  }
}
