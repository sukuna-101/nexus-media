# Matriz de Compatibilidade e Limitações Conhecidas — NEXUS MEDIA 1.0.0

## 1. Compatibilidade de Formatos de Mídia

| Categoria | Formatos | Suporte Real no Runtime Web / PWA | Observações |
| :--- | :--- | :--- | :--- |
| **Áudio Nativo Web** | MP3, AAC/M4A, WAV, OGG/Opus, FLAC, WebM | Reprodução + Equalizador DSP + Análise + Metadados (`music-metadata`) | Totalmente operacional offline via `<audio>` + Web Audio API |
| **Áudio Dependente de Codec** | ALAC (M4A), AIFF, WMA, DSD/DSF/DFF | Extração de metadados local; reprodução depende do decodificador do navegador/OS | Safari suporta ALAC/AIFF nativamente; Chromium depende de codec do sistema |
| **Vídeo** | MP4 (H.264/AAC), WebM (VP8/VP9/Opus), OGV | Reprodução + Legendas SRT/VTT + Picture-in-Picture + Gaveta técnica | MKV/AVI/HEVC dependem de suporte de hardware/codec do navegador ou build nativo |
| **Imagens** | PNG, JPEG, WEBP, GIF, AVIF, SVG (sanitizado) | Galeria com zoom, slideshow e conversão via Canvas | Re-codificação via Canvas remove metadados EXIF |
| **Documentos & Letras** | PDF, Markdown (`.md`), TXT, JSON, LRC, SRT, VTT | Leitor integrado (`pdfjs-dist` para PDF), editor de notas e sincronização LRC | Indexados 100% no dispositivo |

---

## 2. Comparativo Web/PWA vs Capacitor Nativo

| Recurso | Web / PWA (Navegador) | Android Nativo (Capacitor) | iOS Nativo (Capacitor) |
| :--- | :--- | :--- | :--- |
| **Seleção de arquivos e pastas** | `<input type="file">` e `showDirectoryPicker` (Chromium) | `MediaStore` + Storage Access Framework (URI persistente) | `UIDocumentPickerViewController` + security-scoped bookmarks |
| **Revalidação em pastas** | Ao iniciar app / focar aba (requer permissão do browser) | `queryChangedMedia` incremental sem reautorizar SAF | Releitura na sandbox `NexusInbox` + App Group Share Inbox |
| **Escrita direta de tags no disco** | Somente catálogo interno IndexedDB (limitação de browser) | Catálogo local + leitura nativa | Catálogo local + cópia segura na sandbox |
| **Definir como toque (Ringtone)** | Não disponível na Web | Disponível via `WRITE_SETTINGS` em `NexusMediaStorePlugin.kt` | Não permitido pela sandbox iOS |
| **Conversor de Mídia** | WAV PCM, WebM/OGG Opus, PNG/JPEG/WEBP, WebM vídeo via Web Audio/MediaRecorder | Mesma engine WebView + extensão futura nativa | Depende de suporte `MediaRecorder` do WKWebView/iOS |

---

## 3. Limitações Documentadas (Release 1.0.0)

1. **Compilação Nativa Android/iOS Externa**: Os arquivos Kotlin (`NexusMediaStorePlugin.kt`) e Swift (`NexusFileProviderPlugin.swift`) estão prontos e integrados via `fileProviders.ts`, mas a geração de `.apk`/`.ipa` exige Android Studio / Xcode fora deste ambiente Web.
2. **Transferência LAN via HTTP sem Proxy**: Quando acessado diretamente em `http://<IP-LAN>:3000` sem certificados configurados (`HTTPS_KEY_PATH` / `HTTPS_CERT_PATH`), o tráfego depende de confiança na rede Wi-Fi privada; utilize apenas em redes confiáveis.
3. **Cota de Armazenamento do Navegador**: Bibliotecas muito extensas dependem da cota concedida pelo navegador para IndexedDB/OPFS e do modo persistente (`navigator.storage.persist()`).
