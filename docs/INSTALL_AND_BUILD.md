# Instalação, Build e Empacotamento — NEXUS MEDIA 1.0.0

## 1. Ambiente Web / PWA & Servidor LAN (Node.js)

### Pré-requisitos
- Node.js 20+ (ou Bun 1.2+)
- Dependências instaladas na raiz do projeto

### Execução em Desenvolvimento
```bash
npm install
npm run dev
```
O servidor Express + Vite inicia em `http://localhost:3000`.

### Build e Produção Web / PWA
```bash
npm run lint
npm test
npm run build
NODE_ENV=production npm start
```
O build gera o bundle otimizado em `dist/`, incluindo `dist/manifest.webmanifest` e `dist/sw.js` (Workbox offline cache).

---

## 2. Empacotamento Nativo Android (APK / AAB)

O repositório inclui **todos os arquivos nativos Android prontos** em `native/android/`:
- `plugins/NexusMediaStorePlugin.kt` — scanner de áudio/vídeo/imagem, SAF e definidor de toque do sistema.
- `plugins/NexusPlaybackPlugin.kt` — Foreground Media Service, sincronização de Widgets e isenção de bateria.
- `plugins/NexusOverlayPlugin.kt` — overlay nativo de letras flutuantes (`SYSTEM_ALERT_WINDOW`).
- `widgets/NexusPlayerWidgetProvider.kt` + layouts em `res/layout/` e `res/xml/` — Widget 4×1 na tela inicial.
- `AndroidManifest.partial.xml` — permissões, serviços e receiver do widget.

> **Importante:** Este ambiente web não possui Java/Gradle/Android SDK instalados, portanto não gera o binário `.apk` diretamente aqui. Você pode gerar o `.apk` de duas formas:

### Opção A — Automática via GitHub Actions (mais fácil)
1. Suba este projeto para um repositório no GitHub.
2. O workflow `.github/workflows/android-apk.yml` será executado automaticamente.
3. Na aba **Actions**, baixe o artefato **`nexus-media-android-apk`** (`app-debug.apk`).

### Opção B — Local (Android Studio / Gradle)
```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
cp native/android/src/main/java/app/nexusmedia/plugins/*.kt android/app/src/main/java/app/nexusmedia/plugins/
cp native/android/src/main/java/app/nexusmedia/widgets/*.kt android/app/src/main/java/app/nexusmedia/widgets/
cp native/android/src/main/res/layout/*.xml android/app/src/main/res/layout/
cp native/android/src/main/res/xml/*.xml android/app/src/main/res/xml/
npx cap sync android
```
Depois:
1. Mescle o conteúdo de `native/android/AndroidManifest.partial.xml` em `android/app/src/main/AndroidManifest.xml`.
2. Registre na `MainActivity`:
   ```java
   registerPlugin(NexusMediaStorePlugin.class);
   registerPlugin(NexusPlaybackPlugin.class);
   registerPlugin(NexusOverlayPlugin.class);
   ```
3. Compile o APK:
   - Debug (teste): `cd android && ./gradlew assembleDebug`
   - Release (Play Store): assine com sua keystore no Android Studio e rode `./gradlew assembleRelease` (ou `bundleRelease` para `.aab`).

---

## 3. Empacotamento Nativo iOS (IPA / TestFlight / App Store)

Os arquivos nativos iOS estão em `native/ios/Plugin/`:
- `NexusFileProviderPlugin.swift` — seletor de arquivos/pastas com bookmark persistente e App Group.
- `NexusPlaybackPlugin.swift` — `AVAudioSession` em segundo plano (áudio e vídeo como áudio com tela bloqueada), AirPlay/Bluetooth, metadados na tela de bloqueio (`MPNowPlayingInfoCenter`) e estado compartilhado para WidgetKit.
- `Info.partial.plist` — `UIBackgroundModes: audio`, compartilhamento no app Arquivos, permissões de fotos e descrição de Face ID.

### Opção A — IPA sem assinatura via GitHub Actions (sem Mac)
1. Suba o projeto para um repositório no GitHub.
2. Na aba **Actions**, o workflow `.github/workflows/ios-ipa.yml` gera o artefato **`nexus-media-ios-ipa`** (`NEXUS-MEDIA-unsigned.ipa`).
3. Para instalar no iPhone, assine usando **AltStore** ou **Sideloadly**.

### Opção B — Mac com Xcode (TestFlight / App Store)
```bash
npm run build
npm install --no-save @capacitor/core @capacitor/cli @capacitor/ios
npx cap add ios
node scripts/patch-ios-native.mjs
npx cap sync ios
npx cap open ios
```
No Xcode:
1. Arraste os dois arquivos `.swift` de `ios/App/App/Plugins/` para o target **App** (marcando *Copy items if needed* apenas se fora da pasta).
2. Em **Signing & Capabilities**, selecione seu **Team** (Apple Developer) e ative **Background Modes → Audio, AirPlay, and Picture in Picture**.
3. Opcional: adicione **App Groups** (`group.app.nexusmedia.local`) para Share Extension / WidgetKit.
4. Escolha **Product → Archive** para enviar ao TestFlight ou App Store Connect.

---

## 4. Empacotamento Desktop — Windows (`.exe`) & Linux (`.AppImage` / `.deb`)

O projeto inclui um shell **Electron** seguro (`electron/main.cjs` + `electron-builder.json`) que serve `dist/` localmente na porta fixa `127.0.0.1:41783` (mantendo biblioteca, playlists, EQ e PIN persistentes entre reinicializações).

### Automático via GitHub Actions
Ao enviar o projeto para o GitHub, o workflow `.github/workflows/desktop-win-linux.yml` gera dois artefatos na aba **Actions**:
- **`nexus-media-windows-exe`** — instalador NSIS (`*-nsis.exe`) e versão portátil (`*-portable.exe`).
- **`nexus-media-linux`** — pacotes `*.AppImage` e `*.deb`.

### Local (PC)
```bash
npm install --legacy-peer-deps
npm run build
npm install --no-save --legacy-peer-deps electron electron-builder
npx electron-builder --win --x64 --config electron-builder.json --publish never
# ou Linux:
npx electron-builder --linux --x64 --config electron-builder.json --publish never
```
