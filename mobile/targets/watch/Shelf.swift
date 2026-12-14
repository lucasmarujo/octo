import Foundation
import Security

enum Shelf {
  static let service = "dev.marujo.octo.watch"
  static let glanceKey = "glance"

  static func write(_ data: Data, key: String) {
    let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
    let update: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
    if SecItemUpdate(query as CFDictionary, update as CFDictionary) == errSecItemNotFound {
      SecItemAdd(query.merging(update) { $1 } as CFDictionary, nil)
    }
  }
}
