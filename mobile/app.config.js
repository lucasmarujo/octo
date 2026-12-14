const LOCAL_PAIRING = process.env.EXPO_PUBLIC_LOCAL_PAIRING === '1';
const GOOGLE_SERVICES = process.env.GOOGLE_SERVICES_JSON;
const STORE = process.env.EAS_BUILD_PROFILE === 'production';
const NOTIFICATIONS = 'expo-notifications';

function configurePush(plugin, channel) {
  if (!Array.isArray(plugin) || plugin[0] !== NOTIFICATIONS) return plugin;
  const options = { ...plugin[1], defaultChannel: channel };
  if (STORE) options.mode = 'production';
  return [NOTIFICATIONS, options];
}

module.exports = ({ config }) => {
  const plugins = config.plugins.map(plugin => configurePush(plugin, config.extra.notifications.channel));
  return {
    ...config,
    android: GOOGLE_SERVICES ? { ...config.android, googleServicesFile: GOOGLE_SERVICES } : config.android,
    plugins: LOCAL_PAIRING ? [...plugins, ['expo-build-properties', { android: { usesCleartextTraffic: true } }]] : plugins,
  };
};
