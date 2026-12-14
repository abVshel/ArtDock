const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  createRunOncePlugin,
  withAndroidManifest,
  withDangerousMod,
} = require('expo/config-plugins');

const PLUGIN_NAME = 'with-android-bridge';
const PLUGIN_VERSION = '1.0.0';

const REQUIRED_ANDROID_PERMISSIONS = [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.QUERY_ALL_PACKAGES',
];

const FILE_PROVIDER_AUTHORITY = '${applicationId}.artdock.fileprovider';
const FILE_PATHS_RESOURCE = '@xml/artdock_file_paths';
const FILE_PATHS_FILENAME = 'artdock_file_paths.xml';

const FILE_PATHS_XML = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="apk_cache" path="." />
    <files-path name="apk_files" path="." />
</paths>
`;

/**
 * Ensures `AndroidManifest.xml` includes install/query permissions and a
 * dedicated FileProvider pointing to `@xml/artdock_file_paths`.
 */
function withAndroidBridgeManifest(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults;

    AndroidConfig.Permissions.ensurePermissions(
      manifest,
      REQUIRED_ANDROID_PERMISSIONS,
    );

    const mainApplication =
      AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);

    if (!Array.isArray(mainApplication.provider)) {
      mainApplication.provider = [];
    }

    const providerEntry = {
      $: {
        'android:name': 'androidx.core.content.FileProvider',
        'android:authorities': FILE_PROVIDER_AUTHORITY,
        'android:exported': 'false',
        'android:grantUriPermissions': 'true',
      },
      'meta-data': [
        {
          $: {
            'android:name': 'android.support.FILE_PROVIDER_PATHS',
            'android:resource': FILE_PATHS_RESOURCE,
          },
        },
      ],
    };

    const existingIndex = mainApplication.provider.findIndex(
      (provider) =>
        provider?.$?.['android:authorities'] === FILE_PROVIDER_AUTHORITY,
    );

    if (existingIndex >= 0) {
      mainApplication.provider[existingIndex] = providerEntry;
    } else {
      mainApplication.provider.push(providerEntry);
    }

    return modConfig;
  });
}

/**
 * Writes `res/xml/artdock_file_paths.xml` allowing FileProvider access to
 * `cache-path` (where `.apk` downloads are stored) and `files-path`.
 */
function withAndroidFileProviderPaths(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml',
      );
      await fs.promises.mkdir(xmlDir, { recursive: true });
      await fs.promises.writeFile(
        path.join(xmlDir, FILE_PATHS_FILENAME),
        FILE_PATHS_XML,
        'utf8',
      );
      return modConfig;
    },
  ]);
}

function withAndroidBridge(config) {
  config = withAndroidBridgeManifest(config);
  config = withAndroidFileProviderPaths(config);
  return config;
}

module.exports = createRunOncePlugin(
  withAndroidBridge,
  PLUGIN_NAME,
  PLUGIN_VERSION,
);
