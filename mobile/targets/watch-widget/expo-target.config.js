/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'watch-widget',
  name: 'OctoComplications',
  displayName: 'Octo',
  bundleIdentifier: 'dev.marujo.octo.watchkitapp.widgets',
  deploymentTarget: '10.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'Security'],
  entitlements: {
    'keychain-access-groups': ['$(AppIdentifierPrefix)dev.marujo.octo.watch'],
  },
};
