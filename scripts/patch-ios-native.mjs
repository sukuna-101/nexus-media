import fs from 'node:fs';
import path from 'node:path';

const iosAppDir = path.resolve(process.cwd(), 'ios/App/App');
if (!fs.existsSync(iosAppDir)) {
  console.error('ios/App/App folder not found. Run `npx cap add ios` first.');
  process.exit(1);
}

// 1. Copy native Swift plugins into ios/App/App/Plugins
const srcPluginsDir = path.resolve(process.cwd(), 'native/ios/Plugin');
const dstPluginsDir = path.join(iosAppDir, 'Plugins');
if (fs.existsSync(srcPluginsDir)) {
  fs.mkdirSync(dstPluginsDir, { recursive: true });
  for (const file of fs.readdirSync(srcPluginsDir)) {
    if (file.endsWith('.swift')) {
      fs.copyFileSync(path.join(srcPluginsDir, file), path.join(dstPluginsDir, file));
    }
  }
}

// 2. Patch Info.plist with required background audio, file sharing, and usage description keys
const infoPlistPath = path.join(iosAppDir, 'Info.plist');
if (fs.existsSync(infoPlistPath)) {
  let plist = fs.readFileSync(infoPlistPath, 'utf8');

  const additions = [
    [
      'LSSupportsOpeningDocumentsInPlace',
      '    <key>LSSupportsOpeningDocumentsInPlace</key>\n    <true/>',
    ],
    [
      'UIFileSharingEnabled',
      '    <key>UIFileSharingEnabled</key>\n    <true/>',
    ],
    [
      'UIBackgroundModes',
      '    <key>UIBackgroundModes</key>\n    <array>\n        <string>audio</string>\n    </array>',
    ],
    [
      'NSAppleMusicUsageDescription',
      '    <key>NSAppleMusicUsageDescription</key>\n    <string>Permite importar músicas armazenadas localmente no dispositivo para reprodução offline.</string>',
    ],
    [
      'NSPhotoLibraryUsageDescription',
      '    <key>NSPhotoLibraryUsageDescription</key>\n    <string>Permite importar fotos e vídeos escolhidos por você para sua galeria local no NEXUS MEDIA.</string>',
    ],
    [
      'NSPhotoLibraryAddUsageDescription',
      '    <key>NSPhotoLibraryAddUsageDescription</key>\n    <string>Permite salvar imagens e vídeos exportados pelo NEXUS MEDIA na sua galeria.</string>',
    ],
    [
      'NSFaceIDUsageDescription',
      '    <key>NSFaceIDUsageDescription</key>\n    <string>Permite desbloquear a Pasta Privada do NEXUS MEDIA com segurança.</string>',
    ],
    [
      'ITSAppUsesNonExemptEncryption',
      '    <key>ITSAppUsesNonExemptEncryption</key>\n    <false/>',
    ],
  ];

  const missing = additions
    .filter(([key]) => !plist.includes(`<key>${key}</key>`))
    .map(([, snippet]) => snippet);

  if (missing.length > 0) {
    const closeIdx = plist.lastIndexOf('</dict>');
    if (closeIdx !== -1) {
      plist = `${plist.slice(0, closeIdx)}${missing.join('\n')}\n${plist.slice(closeIdx)}`;
      fs.writeFileSync(infoPlistPath, plist, 'utf8');
    }
  }
}

console.log('NEXUS MEDIA native iOS patch applied successfully.');
