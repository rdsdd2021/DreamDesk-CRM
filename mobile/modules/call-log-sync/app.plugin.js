const { withAndroidManifest, withGradleProperties } = require("@expo/config-plugins");

const REQUIRED_PERMISSIONS = [
  "android.permission.READ_CALL_LOG",
  "android.permission.READ_PHONE_STATE",
  "android.permission.READ_PHONE_NUMBERS",
  "android.permission.CALL_PHONE",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
  "android.permission.RECEIVE_BOOT_COMPLETED",
  "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
  "android.permission.WAKE_LOCK",
  "android.permission.SYSTEM_ALERT_WINDOW",
];

function ensurePermission(manifest, permissionName) {
  if (!manifest["uses-permission"]) {
    manifest["uses-permission"] = [];
  }
  const exists = manifest["uses-permission"].some(
    (item) => item?.$?.["android:name"] === permissionName
  );
  if (!exists) {
    manifest["uses-permission"].push({
      $: { "android:name": permissionName },
    });
  }
}

function ensureReceiver(application, receiverDef) {
  if (!application.receiver) {
    application.receiver = [];
  }
  const name = receiverDef.$["android:name"];
  const exists = application.receiver.some((r) => r?.$?.["android:name"] === name);
  if (!exists) {
    application.receiver.push(receiverDef);
  }
}

function ensureService(application, serviceDef) {
  if (!application.service) {
    application.service = [];
  }
  const name = serviceDef.$["android:name"];
  const exists = application.service.some((s) => s?.$?.["android:name"] === name);
  if (!exists) {
    application.service.push(serviceDef);
  }
}

function upsertGradleProperty(properties, key, value) {
  const existing = properties.find((p) => p.type === "property" && p.key === key);
  if (existing) {
    existing.value = value;
  } else {
    properties.push({ type: "property", key, value });
  }
}

module.exports = function withCallLogSync(config) {
  config = withGradleProperties(config, (modConfig) => {
    upsertGradleProperty(modConfig.modResults, "reactNativeArchitectures", "arm64-v8a");
    upsertGradleProperty(modConfig.modResults, "android.enableMinifyInReleaseBuilds", "true");
    upsertGradleProperty(modConfig.modResults, "android.enableShrinkResourcesInReleaseBuilds", "true");
    return modConfig;
  });

  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    for (const perm of REQUIRED_PERMISSIONS) {
      ensurePermission(manifest, perm);
    }

    const application = manifest.application?.[0];
    if (!application) return modConfig;

    const activities = application.activity;
    if (Array.isArray(activities) && activities.length > 0) {
      const mainActivity =
        activities.find((a) => a?.$?.["android:name"] === ".MainActivity") || activities[0];
      if (mainActivity) {
        mainActivity.$ = mainActivity.$ || {};
        mainActivity.$["android:windowSoftInputMode"] = "adjustResize";
      }
    }

    ensureReceiver(application, {
      $: {
        "android:name": "expo.modules.calllogsync.PhoneStateReceiver",
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.intent.action.PHONE_STATE" } }],
        },
      ],
    });

    ensureReceiver(application, {
      $: {
        "android:name": "expo.modules.calllogsync.BootCompletedReceiver",
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [
            { $: { "android:name": "android.intent.action.BOOT_COMPLETED" } },
            { $: { "android:name": "android.intent.action.MY_PACKAGE_REPLACED" } },
          ],
        },
      ],
    });

    ensureService(application, {
      $: {
        "android:name": "expo.modules.calllogsync.CallSyncForegroundService",
        "android:exported": "false",
        "android:foregroundServiceType": "dataSync",
      },
    });

    ensureService(application, {
      $: {
        "android:name": "expo.modules.calllogsync.CallerIdOverlayService",
        "android:exported": "false",
        "android:foregroundServiceType": "dataSync",
      },
    });

    return modConfig;
  });
};
