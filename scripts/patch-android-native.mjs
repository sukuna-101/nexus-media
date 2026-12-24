import fs from 'node:fs';
import path from 'node:path';

const androidRoot = path.resolve(process.cwd(), 'android');
if (!fs.existsSync(androidRoot)) {
  console.error('android/ folder not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Copy Kotlin plugins, widgets, and XML resources
const copies = [
  ['native/android/src/main/java/app/nexusmedia/plugins', 'android/app/src/main/java/app/nexusmedia/plugins'],
  ['native/android/src/main/java/app/nexusmedia/widgets', 'android/app/src/main/java/app/nexusmedia/widgets'],
  ['native/android/src/main/res/layout', 'android/app/src/main/res/layout'],
  ['native/android/src/main/res/xml', 'android/app/src/main/res/xml'],
];

for (const [srcRel, dstRel] of copies) {
  const src = path.resolve(process.cwd(), srcRel);
  const dst = path.resolve(process.cwd(), dstRel);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(dst, { recursive: true });
  for (const file of fs.readdirSync(src)) {
    fs.copyFileSync(path.join(src, file), path.join(dst, file));
  }
}

// 2. Ensure root android/build.gradle includes Kotlin Gradle Plugin classpath
const rootGradlePath = path.join(androidRoot, 'build.gradle');
if (fs.existsSync(rootGradlePath)) {
  let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
  if (!rootGradle.includes('kotlin-gradle-plugin')) {
    rootGradle = rootGradle.replace(
      /(dependencies\s*\{)/,
      `$1\n        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21"`
    );
    fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
  }
}

// 3. Ensure android/app/build.gradle applies kotlin-android & adds androidx.documentfile
const appGradlePath = path.join(androidRoot, 'app/build.gradle');
if (fs.existsSync(appGradlePath)) {
  let appGradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!appGradle.includes('kotlin-android') && !appGradle.includes('org.jetbrains.kotlin.android')) {
    appGradle = appGradle.replace(
      /(apply plugin:\s*['"]com\.android\.application['"])/,
      `$1\napply plugin: 'kotlin-android'`
    );
  }
  if (!appGradle.includes('kotlinOptions')) {
    appGradle = appGradle.replace(
      /(android\s*\{)/,
      `$1\n    kotlinOptions {\n        jvmTarget = '21'\n    }`
    );
  }
  if (!appGradle.includes('androidx.documentfile:documentfile')) {
    appGradle = appGradle.replace(
      /(dependencies\s*\{)/,
      `$1\n    implementation "androidx.documentfile:documentfile:1.0.1"`
    );
  }
  fs.writeFileSync(appGradlePath, appGradle, 'utf8');
}

// 4. Patch AndroidManifest.xml with required permissions, services, and widget receiver
const manifestPath = path.join(androidRoot, 'app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
    '<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />',
    '<uses-permission android:name="android.permission.WRITE_SETTINGS" />',
  ];
  const missingPerms = perms.filter((p) => {
    const match = p.match(/android:name="([^"]+)"/);
    return match && !xml.includes(match[1]);
  });
  if (missingPerms.length > 0) {
    xml = xml.replace('</manifest>', `    ${missingPerms.join('\n    ')}\n</manifest>`);
  }

  const components = `
        <service
            android:name="app.nexusmedia.plugins.NexusPlaybackForegroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />
        <service
            android:name="app.nexusmedia.plugins.NexusFloatingLyricsService"
            android:enabled="true"
            android:exported="false" />
        <receiver
            android:name="app.nexusmedia.widgets.NexusPlayerWidgetProvider"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/nexus_player_widget_info" />
        </receiver>
`;
  if (!xml.includes('NexusPlaybackForegroundService')) {
    xml = xml.replace('</application>', `${components}    </application>`);
  }
  fs.writeFileSync(manifestPath, xml, 'utf8');
}

// 5. Register Capacitor plugins in MainActivity.java or MainActivity.kt
function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java' || entry.name === 'MainActivity.kt') {
      return full;
    }
  }
  return null;
}

const mainActivity = findMainActivity(path.join(androidRoot, 'app/src/main/java'));
if (mainActivity) {
  let code = fs.readFileSync(mainActivity, 'utf8');
  if (!code.includes('NexusMediaStorePlugin')) {
    if (mainActivity.endsWith('.java')) {
      code = code.replace(
        /(package\s+[^;]+;)/,
        `$1\n\nimport android.os.Bundle;\nimport app.nexusmedia.plugins.NexusMediaStorePlugin;\nimport app.nexusmedia.plugins.NexusPlaybackPlugin;\nimport app.nexusmedia.plugins.NexusOverlayPlugin;`
      );
      code = code.replace(
        /public class MainActivity extends BridgeActivity\s*\{\s*\}/,
        `public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NexusMediaStorePlugin.class);
        registerPlugin(NexusPlaybackPlugin.class);
        registerPlugin(NexusOverlayPlugin.class);
        super.onCreate(savedInstanceState);
    }
}`
      );
    } else {
      code = code.replace(
        /(package\s+[^\n]+)/,
        `$1\n\nimport android.os.Bundle\nimport app.nexusmedia.plugins.NexusMediaStorePlugin\nimport app.nexusmedia.plugins.NexusPlaybackPlugin\nimport app.nexusmedia.plugins.NexusOverlayPlugin`
      );
      code = code.replace(
        /class MainActivity\s*:\s*BridgeActivity\(\)\s*(\{\s*\})?/,
        `class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(NexusMediaStorePlugin::class.java)
        registerPlugin(NexusPlaybackPlugin::class.java)
        registerPlugin(NexusOverlayPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}`
      );
    }
    fs.writeFileSync(mainActivity, code, 'utf8');
  }
}

console.log('NEXUS MEDIA native Android patch applied successfully.');
