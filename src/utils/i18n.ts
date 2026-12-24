export type AppLang = 'pt-BR' | 'en-US';

const DICTIONARY = {
  'pt-BR': {
    nav_inicio: 'Início',
    nav_musicas: 'Músicas',
    nav_videos: 'Vídeos',
    nav_albuns: 'Álbuns',
    nav_artistas: 'Artistas',
    nav_playlists: 'Playlists',
    nav_galeria: 'Galeria',
    nav_documentos: 'Documentos',
    nav_favoritos: 'Favoritos',
    nav_recentes: 'Recentes',
    nav_historico: 'Histórico',
    nav_media_hub: 'File Manager',
    nav_audio_lab: 'Audio Lab',
    nav_conversor: 'Conversor',
    nav_transferencia: 'Transferir LAN',
    nav_memorias: 'Memórias & Uso',
    nav_tokenizer: 'Tokenizador',
    nav_download_center: 'Downloads',
    nav_configuracoes: 'Configurações',
    search_placeholder: 'Buscar músicas, vídeos, documentos, pastas...',
    import_media: 'Importar Mídia',
    add_content: 'Adicionar conteúdo',
    explore_library: 'Explorar Biblioteca',
    your_library: 'Sua Biblioteca',
    recommendations: 'Recomendações',
    see_more: 'Ver mais',
    now_playing: 'Reproduzindo em Andamento',
    equalizer: 'Equalizador',
    appearance: 'Aparência',
    settings_title: 'Configurações & Armazenamento',
    queue_title: 'Fila de Reprodução',
    cancel: 'Cancelar',
    confirm: 'Confirmar',
    save: 'Salvar',
    offline_notice: 'Modo Offline — Biblioteca local ativa',
    file_manager_title: 'NEXUS FILE MANAGER',
    file_manager_subtitle: 'Receba, classifique, organize em pastas locais e proteja seus arquivos com privacidade local-first.',
    folders: 'Pastas',
    documents: 'Documentos',
    images: 'Imagens',
    archives: 'Compactados',
    other_files: 'Outros arquivos',
    pending_imports: 'Importações pendentes',
    all_items: 'Todos',
    search_settings: 'Buscar nas configurações...',
    greeting_morning: 'Bom dia',
    greeting_afternoon: 'Boa tarde',
    greeting_evening: 'Boa noite',
    local_archive_ready: 'Acervo local pronto',
    customize_home: 'Personalizar Início',
    tools_and_studio: 'Ferramentas & Estúdio',
  },
  'en-US': {
    nav_inicio: 'Home',
    nav_musicas: 'Music',
    nav_videos: 'Videos',
    nav_albuns: 'Albums',
    nav_artistas: 'Artists',
    nav_playlists: 'Playlists',
    nav_galeria: 'Gallery',
    nav_documentos: 'Documents',
    nav_favoritos: 'Favorites',
    nav_recentes: 'Recent',
    nav_historico: 'History',
    nav_media_hub: 'File Manager',
    nav_audio_lab: 'Audio Lab',
    nav_conversor: 'Converter',
    nav_transferencia: 'LAN Transfer',
    nav_memorias: 'Memories & Usage',
    nav_tokenizer: 'Tokenizer',
    nav_download_center: 'Downloads',
    nav_configuracoes: 'Settings',
    search_placeholder: 'Search music, videos, documents, folders...',
    import_media: 'Import Media',
    add_content: 'Add content',
    explore_library: 'Explore Library',
    your_library: 'Your Library',
    recommendations: 'Recommendations',
    see_more: 'See more',
    now_playing: 'Now Playing',
    equalizer: 'Equalizer',
    appearance: 'Appearance',
    settings_title: 'Settings & Storage',
    queue_title: 'Playback Queue',
    cancel: 'Cancel',
    confirm: 'Confirm',
    save: 'Save',
    offline_notice: 'Offline Mode — Local library active',
    file_manager_title: 'NEXUS FILE MANAGER',
    file_manager_subtitle: 'Receive, classify, organize in local folders, and protect your files locally.',
    folders: 'Folders',
    documents: 'Documents',
    images: 'Images',
    archives: 'Archives',
    other_files: 'Other files',
    pending_imports: 'Pending imports',
    all_items: 'All',
    search_settings: 'Search settings...',
    greeting_morning: 'Good morning',
    greeting_afternoon: 'Good afternoon',
    greeting_evening: 'Good evening',
    local_archive_ready: 'Local library ready',
    customize_home: 'Customize Home',
    tools_and_studio: 'Tools & Studio',
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY['pt-BR'];

export function translate(lang: AppLang, key: TranslationKey): string {
  return DICTIONARY[lang]?.[key] ?? DICTIONARY['pt-BR'][key];
}

export function formatLocalizedDate(timestamp: number, lang: AppLang): string {
  try {
    return new Intl.DateTimeFormat(lang, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function formatLocalizedTime(timestamp: number, lang: AppLang): string {
  try {
    return new Intl.DateTimeFormat(lang, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleTimeString();
  }
}
