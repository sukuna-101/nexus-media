# NEXUS MEDIA — Release 1.0.0

Central multimídia **100% local-first** construída com **React 19**, **TypeScript**, **Vite**, **Tailwind CSS**, **Express**, **IndexedDB/OPFS**, **Web Audio API**, **PWA** e pontes nativas **Capacitor (Android & iOS)**.

Inclui 5 temas visuais completos: **Dark Romance** (padrão), **Johan Liebert**, **BLUE — OCEANO**, **Midnight Black** e **Auto**.

---

## Principais Recursos

- **Audio Lab & Reprodução Avançada (`src/services/audioEngine.ts`)**:
  - Motor Web Audio com equalizador gráfico de **10, 15 ou 31 bandas** (`BiquadFilterNode`), pré-amplificação automática/manual, Bass Boost, Virtualizer estéreo, Loudness, Compressor, Reverb e **Limiter Anti-Clipping** (`DynamicsCompressorNode` em `-1 dB / 12:1`).
  - Agendamento *gapless* com duplo deck, crossfade configurável, velocidade (0.5x–2.0x), Sleep Timer, A-B Loop, Wake Lock, Media Session API e pausa automática ao desconectar fones de áudio.
- **Music Hub & Biblioteca Inteligente (`src/components/MusicHubView.tsx`, `src/components/LibraryViews.tsx`)**:
  - Organização por faixas, artistas, álbuns, gêneros, pastas e playlists inteligentes (Favoritos, Mais Tocadas, Recentes e regras customizadas).
  - Scanner inteligente com deduplicação **SHA-256 incremental** em Web Worker (`src/workers/sha256.worker.ts`), monitoramento de pastas via File System Access API e checkpoints retomáveis para lotes de 500 a 5.000+ itens.
  - Letras sincronizadas LRC (`src/components/LyricsPanel.tsx`) e busca opcional no **LRCLIB**, **MusicBrainz** e **Cover Art Archive** (com timeouts via `AbortController` e sem sobrescrever tags locais existentes).
- **Player de Vídeo, Galeria, Documentos & Conversor**:
  - Player responsivo com legendas `.vtt`/`.srt`, Picture-in-Picture, atalhos e gaveta técnica.
  - Galeria com zoom/slideshow, leitor PDF/Markdown/TXT/JSON e conversor local no navegador (WAV PCM, WebM/OGG Opus, PNG/JPEG/WEBP, WebM vídeo).
- **Transferência LAN via QR Code (`server.ts`, `src/utils/transferSecurity.ts`)**:
  - Pareamento efêmero por PIN de 6 dígitos trocado por Bearer token com escopo (`host` vs `peer`), bloqueio anti-brute-force por IP, verificação SHA-256, cabeçalhos de segurança HTTP, suporte opcional a TLS local (`HTTPS_KEY_PATH` / `HTTPS_CERT_PATH`) e staging temporário confinado em disco.
- **Pontes Nativas Capacitor (`capacitor.config.json`, `native/`, `src/services/fileProviders.ts`)**:
  - Código-fonte nativo Kotlin (`NexusMediaStorePlugin.kt` — `MediaStore`, `ContentResolver`, SAF persistente, delta sync) e Swift (`NexusFileProviderPlugin.swift` — `UIDocumentPickerViewController` + security-scoped access + App Group Share Extension).

---

## Scripts Disponíveis

```bash
# Iniciar servidor de desenvolvimento (Express + Vite na porta 3000)
npm run dev

# Executar suíte de testes unitários (módulos puros, estresse 500–5000 itens, segurança LAN, bridges, DSP)
npm test

# Verificar tipagem TypeScript
npm run lint

# Gerar build de produção (inclui PWA Service Worker e Web App Manifest)
npm run build

# Executar em produção após o build
NODE_ENV=production npm start
```

---

## Documentação de Lançamento

- [Instalação, Build e Empacotamento Capacitor](./docs/INSTALL_AND_BUILD.md)
- [Matriz de Compatibilidade e Limitações Conhecidas](./docs/COMPATIBILITY_AND_LIMITATIONS.md)
- [Política de Privacidade e Segurança](./docs/PRIVACY_AND_SECURITY.md)
