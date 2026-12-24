# Política de Privacidade e Segurança — NEXUS MEDIA 1.0.0

## 1. Filosofia 100% Local-First

O **NEXUS MEDIA** foi arquitetado para processar e armazenar sua coleção multimídia diretamente no seu dispositivo:

- **Zero telemetria e zero contas obrigatórias**: Nenhum arquivo de áudio, vídeo, imagem, documento ou histórico de reprodução é enviado para servidores externos para análise ou armazenamento em nuvem.
- **Persistência local**: Biblioteca, playlists, capas extraídas, configurações e histórico permanecem no armazenamento local do navegador (**IndexedDB / OPFS / localStorage**).
- **Novas instalações vazias**: O aplicativo sempre inicia sem músicas ou históricos fictícios. Dados de exemplo só são adicionados se você clicar explicitamente em **"Popular biblioteca com exemplos"**.

---

## 2. Consultas Externas Opcionais (Somente por Ação/Preferência)

Quando habilitadas ou acionadas pelo usuário para enriquecimento de metadados:
- **LRCLIB (`lrclib.net`)**: Envia apenas título, artista, álbum e duração da faixa para buscar letras sincronizadas `.lrc`.
- **MusicBrainz / Cover Art Archive**: Envia apenas título, artista ou nome do álbum para sugerir metadados ou capas ausentes (respeitando timeout de 8s via `AbortController` e nunca sobrescrevendo tags locais já preenchidas).
- **Assistente AI opcional (se configurado)**: Caso o usuário insira chave própria no ambiente de build/servidor, chamadas ocorrem via rota configurada pelo projeto; o app nunca envia seus arquivos de mídia binários.

---

## 3. Segurança da Transferência LAN (`server.ts` & `transferSecurity.ts`)

O módulo de **Transferência LAN** funciona como ponte temporária entre dispositivos na mesma rede:
- **Pareamento por PIN + Bearer Token com Escopo**: O PIN de 6 dígitos é trocado por tokens criptográficos aleatórios (`crypto.randomBytes(24)`), diferenciando `host` (anfitrião) e `peer` (dispositivo pareado) com comparação em tempo constante (`constantTimeEqual`).
- **Proteção contra Brute-Force**: Bloqueio progressivo por IP após tentativas inválidas de PIN (`PinAttemptLimiter`) e limite de criação de sessões (`SessionCreateLimiter`).
- **Confinamento e Sanitização de Arquivos**: Arquivos temporários ficam confinados em `os.tmpdir()/nexus-transfer-tmp` com permissões restritas (`0o700`/`0o600`), limpeza automática por expiração (15 min), limites de 100 MB por arquivo e 350 MB globais, bloqueio de MIME executável/XSS em download (`application/octet-stream` + `X-Content-Type-Options: nosniff`), escape seguro em `Content-Disposition` e verificação opcional de integridade **SHA-256**.
- **Cabeçalhos HTTP**: `X-Powered-By` desabilitado, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` e `Permissions-Policy`.

---

## 4. Permissões Nativas (Capacitor Android & iOS)

- **Android**: Utiliza permissões granulares `READ_MEDIA_AUDIO`, `READ_MEDIA_VIDEO` e `READ_MEDIA_IMAGES` (API 33+) ou `READ_EXTERNAL_STORAGE` (API ≤ 32) e Storage Access Framework (`ACTION_OPEN_DOCUMENT_TREE`), **sem solicitar** `MANAGE_EXTERNAL_STORAGE`.
- **iOS**: Respeita integralmente a sandbox da Apple via `UIDocumentPickerViewController` (*security-scoped resources*) e App Group compartilhado declarado.
