import fs from "fs";
import path from "path";

const rootDir = process.cwd();
const androidDir = path.join(rootDir, "android");
const appDir = path.join(androidDir, "app");
const mainDir = path.join(appDir, "src", "main");
const resDir = path.join(mainDir, "res");
const manifestPath = path.join(mainDir, "AndroidManifest.xml");
const buildGradlePath = path.join(appDir, "build.gradle");
const variablesGradlePath = path.join(androidDir, "variables.gradle");
const publicDir = path.join(rootDir, "public");

if (!fs.existsSync(manifestPath)) {
  console.error("[configure-android] android/ not initialized. Run `npx cap add android` first.");
  process.exit(1);
}

// 1. Copy 3D TV banner and Launcher Icons from public/
const drawableDir = path.join(resDir, "drawable");
fs.mkdirSync(drawableDir, { recursive: true });

const tvBannerSrc = path.join(publicDir, "tv-banner.png");
if (fs.existsSync(tvBannerSrc)) {
  fs.copyFileSync(tvBannerSrc, path.join(drawableDir, "tv_banner.png"));
}

const icon192 = path.join(publicDir, "pwa-192x192.png");
const icon512 = path.join(publicDir, "pwa-512x512.png");
const iconMaskable = path.join(publicDir, "pwa-maskable-512x512.png");
const mipmapFolders = [
  { name: "mipmap-mdpi", src: icon192, fg: iconMaskable },
  { name: "mipmap-hdpi", src: icon192, fg: iconMaskable },
  { name: "mipmap-xhdpi", src: icon192, fg: iconMaskable },
  { name: "mipmap-xxhdpi", src: icon512, fg: iconMaskable },
  { name: "mipmap-xxxhdpi", src: icon512, fg: iconMaskable },
];

for (const folder of mipmapFolders) {
  const targetDir = path.join(resDir, folder.name);
  if (fs.existsSync(targetDir) && fs.existsSync(folder.src)) {
    fs.copyFileSync(folder.src, path.join(targetDir, "ic_launcher.png"));
    fs.copyFileSync(folder.src, path.join(targetDir, "ic_launcher_round.png"));
    if (fs.existsSync(folder.fg)) {
      fs.copyFileSync(folder.fg, path.join(targetDir, "ic_launcher_foreground.png"));
    }
  }
}

const bgXmlPath = path.join(resDir, "values", "ic_launcher_background.xml");
if (fs.existsSync(bgXmlPath)) {
  fs.writeFileSync(
    bgXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#000000</color>\n</resources>\n`,
    "utf8"
  );
}

// 2. Patch AndroidManifest.xml for Android Mobile, Tablet, Android TV (Leanback), Notifications & Google OAuth Deep-Link
let manifest = fs.readFileSync(manifestPath, "utf8");

if (!manifest.includes("android.software.leanback")) {
  manifest = manifest.replace(
    "<application",
    `    <uses-feature android:name="android.software.leanback" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <application`
  );
}

for (const perm of [
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.VIBRATE",
  "android.permission.WAKE_LOCK",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
  "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
  "android.permission.RECEIVE_BOOT_COMPLETED",
]) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      "<application",
      `    <uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

if (!manifest.includes("android:banner=")) {
  manifest = manifest.replace(
    "<application",
    `<application
        android:banner="@drawable/tv_banner"
        android:usesCleartextTraffic="true"
        android:hardwareAccelerated="true"`
  );
}

if (!manifest.includes("android.intent.category.LEANBACK_LAUNCHER")) {
  manifest = manifest.replace(
    '<category android:name="android.intent.category.LAUNCHER" />',
    `<category android:name="android.intent.category.LAUNCHER" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />`
  );
}

if (!manifest.includes('android:scheme="com.auracine.app"')) {
  manifest = manifest.replace(
    "</activity>",
    `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.auracine.app" android:host="auth" />
            </intent-filter>
        </activity>`
  );
}

// Allow smooth rotation & orientation across phones, tablets, and landscape TVs
manifest = manifest.replace(/android:screenOrientation="[^"]*"/g, 'android:screenOrientation="unspecified"');

fs.writeFileSync(manifestPath, manifest, "utf8");

// 3. Ensure wide Android compatibility & v27.05 (versionCode 2705) in build.gradle
if (fs.existsSync(variablesGradlePath)) {
  let vars = fs.readFileSync(variablesGradlePath, "utf8");
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/, "minSdkVersion = 26");
  fs.writeFileSync(variablesGradlePath, vars, "utf8");
}

if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, "utf8");
  if (!gradle.includes('applicationId "com.auracine.app"')) {
    gradle = gradle.replace(/applicationId\s+"[^"]+"/, 'applicationId "com.auracine.app"');
  }
  gradle = gradle.replace(/versionCode\s+\d+/, "versionCode 2705");
  gradle = gradle.replace(/versionName\s+"[^"]+"/, 'versionName "27.05"');
  fs.writeFileSync(buildGradlePath, gradle, "utf8");
}

console.log("[AuraCine] Configured v27.05 AndroidManifest.xml (TV, Notifications, Background Media, Deep-Link Auth) & 3D Icons.");
