/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'watch',
  name: 'OctoWatch',
  displayName: 'Octo',
  bundleIdentifier: '.watchkitapp',
  deploymentTarget: '10.0',
  icon: '../../assets/icon.png',
  frameworks: ['SwiftUI', 'WatchConnectivity', 'WidgetKit', 'UserNotifications', 'Security'],
  entitlements: {
    'keychain-access-groups': ['$(AppIdentifierPrefix)dev.marujo.octo.watch'],
  },
};
