const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

/**
 * Which addresses Android lets the app reach without encryption.
 *
 * Plain http is allowed in general, because plenty of podcasts and blogs still
 * publish their feeds, episodes and pictures on it, and a reader cannot change
 * that. It is refused for the servers that carry a sign-in, a purchase, a
 * conversation or an update, whatever address the app is handed for them.
 *
 * This has to be a file of the app's own. Readium ships one (http to localhost
 * only, for its book server), and once any library has one Android ignores
 * `usesCleartextTraffic`: every http feed was refused while the manifest said
 * they were allowed. `tools:replace` puts ours in place of Readium's, and
 * localhost is covered by the general rule.
 */
const HTTPS_ONLY = ['open-citadel.online', 'cr8-xyz.art', 'revenuecat.com', 'expo.dev'];
const NAME = 'open_citadel_network_security';

const FILE = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true" />
    <domain-config cleartextTrafficPermitted="false">
${HTTPS_ONLY.map((domain) => `        <domain includeSubdomains="true">${domain}</domain>`).join('\n')}
    </domain-config>
</network-security-config>
`;

module.exports = function withNetworkSecurity(config) {
  const withFile = withDangerousMod(config, [
    'android',
    (config) => {
      const folder = path.join(config.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, `${NAME}.xml`), FILE);
      return config;
    },
  ]);
  return withAndroidManifest(withFile, (config) => {
    const manifest = AndroidConfig.Manifest.ensureToolsAvailable(config.modResults);
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    application.$['android:networkSecurityConfig'] = `@xml/${NAME}`;
    const replaced = new Set((application.$['tools:replace'] ?? '').split(',').filter(Boolean));
    application.$['tools:replace'] = [...replaced.add('android:networkSecurityConfig')].join(',');
    config.modResults = manifest;
    return config;
  });
};
