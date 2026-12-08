const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const PROD_MAIN_NETWORK_SECURITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

const QA_MAIN_NETWORK_SECURITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

const DEBUG_NETWORK_SECURITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="user" />
      <certificates src="system" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

/**
 * Configures strict no-cleartext HTTPS in release/standalone builds (src/main),
 * trusting user-installed CAs only in non-production QA/dev builds, while allowing
 * local Metro HTTP (localhost/10.0.2.2) in debug builds (src/debug).
 */
module.exports = function withDebugNetworkSecurity(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const appEnv = (process.env.EXPO_PUBLIC_APP_ENV || cfg.extra?.environment || "development").toLowerCase();
      const mainXml = appEnv === "production" ? PROD_MAIN_NETWORK_SECURITY_XML : QA_MAIN_NETWORK_SECURITY_XML;
      const mainXmlDir = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
      const debugXmlDir = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "debug", "res", "xml");
      fs.mkdirSync(mainXmlDir, { recursive: true });
      fs.mkdirSync(debugXmlDir, { recursive: true });
      fs.writeFileSync(path.join(mainXmlDir, "network_security_config.xml"), mainXml, "utf8");
      fs.writeFileSync(path.join(debugXmlDir, "network_security_config.xml"), DEBUG_NETWORK_SECURITY_XML, "utf8");
      return cfg;
    },
  ]);

  return config;
};
