import { useEffect, useState } from "react";

export type AppLanguage = "es" | "en" | "pt" | "fr" | "it" | "de";

export interface LanguageOption {
  code: AppLanguage;
  label: string;
  nativeName: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "es", label: "ES", nativeName: "Español" },
  { code: "en", label: "EN", nativeName: "English" },
  { code: "pt", label: "PT", nativeName: "Português" },
  { code: "fr", label: "FR", nativeName: "Français" },
  { code: "it", label: "IT", nativeName: "Italiano" },
  { code: "de", label: "DE", nativeName: "Deutsch" },
];

const LANG_STORAGE_KEY = "streamflow_app_lang";
const LANG_EVENT = "streamflow_lang_changed";

const VALID_LANGS = new Set<AppLanguage>(["es", "en", "pt", "fr", "it", "de"]);

type TargetLang = Exclude<AppLanguage, "es">;

// Built-in client-side phrase dictionary (no external translator widgets or network calls)
const DICTIONARY: Record<TargetLang, Record<string, string>> = {
  en: {
    "Inicio": "Home",
    "Películas": "Movies",
    "Series": "Series",
    "Música": "Music",
    "Anime": "Anime",
    "Doramas": "Dramas",
    "Publicaciones": "Posts",
    "Muro": "Feed",
    "Buscar": "Search",
    "Chat": "Chat",
    "Chat y Amigos": "Chat & Friends",
    "Ajustes": "Settings",
    "Cuenta": "Account",
    "Cuentas y Configuración": "Accounts & Settings",
    "Cuenta y Principal": "Account & Main",
    "Principal": "Main",
    "Principal y Perfiles": "Main & Profiles",
    "Centro StreamFlow": "StreamFlow Center",
    "Abrir Centro StreamFlow": "Open StreamFlow Center",
    "País de disponibilidad": "Country availability",
    "País de Disponibilidad": "Country availability",
    "Todos los países": "All countries",
    "Idioma de la página": "Page language",
    "Traductor integrado de StreamFlow": "Built-in StreamFlow translator",
    "Cambia el idioma de toda la interfaz al instante sin servicios externos.": "Switch the entire interface language instantly without external services.",
    "Atajos de teclado": "Keyboard shortcuts",
    "Accesos rápidos": "Quick actions",
    "Instalar app": "Install app",
    "Favoritos": "Favorites",
    "Notificaciones": "Notifications",
    "Seguridad y Contraseña": "Security & Password",
    "Privacidad y Legal": "Privacy & Legal",
    "Panel Administrador": "Admin Panel",
    "Cerrar Sesión": "Sign Out",
    "Iniciar Sesión": "Sign In",
    "Iniciar sesión": "Sign In",
    "Iniciar sesión con Google": "Sign in with Google",
    "Conectar Google (Navegador seguro)": "Connect Google (Secure browser)",
    "Entrar con Correo": "Sign in with Email",
    "Crear Cuenta Nueva": "Create New Account",
    "Registrarme": "Sign Up",
    "Vincular con Google": "Link with Google",
    "Vinculación con Google": "Google Account Linking",
    "Completar Vínculo": "Complete Link",
    "Aplicar Código": "Apply Code",
    "Tema de color": "Color theme",
    "Cursor personalizable": "Custom cursor",
    "Activo": "Active",
    "Desactivado": "Disabled",
    "Desactivar cursor": "Disable cursor",
    "Activar cursor": "Enable cursor",
    "Correo Electrónico (Privado)": "Email Address (Private)",
    "Correo verificado": "Email verified",
    "Pendiente de verificación": "Pending verification",
    "Verificar correo": "Verify email",
    "Comprobar": "Check",
    "Código de Amigo": "Friend Code",
    "Copiar": "Copy",
    "Copiado": "Copied",
    "Copiar UID": "Copy UID",
    "Guardar Perfil": "Save Profile",
    "Historial": "History",
    "Watch Party": "Watch Party",
    "Sin conexión": "Offline",
    "Recomendados": "Recommended",
    "Continuar viendo": "Continue watching",
    "Reproducir": "Play",
    "Escuchar": "Listen",
    "Más información": "More info",
    "Ver todo": "View all",
    "Todo": "All",
    "Tendencias": "Trending",
    "Recientes": "Recent",
    "Nuevos lanzamientos": "New releases",
    "Destacados": "Featured",
    "Búsquedas recientes": "Recent searches",
    "Limpiar": "Clear",
    "Sugeridos del catálogo": "Catalog suggestions",
    "Preguntar a la IA": "Ask AI",
    "¿Qué veo hoy?": "What to watch?",
    "Ideas rápidas": "Quick ideas",
    "Sugerir": "Suggest",
    "Buscar títulos, artistas o año...": "Search titles, artists or year...",
    "Busca películas, series, anime, artistas o año...": "Search movies, series, anime, artists or year...",
    "Filtrar por": "Filter by",
    "Ordenar por": "Sort by",
    "Cerrar": "Close",
    "Cancelar": "Cancel",
    "Guardar": "Save",
    "Eliminar": "Delete",
    "Confirmar": "Confirm",
    "Aceptar": "Accept",
    "Volver": "Back",
    "Activar +18": "Unlock +18",
    "Desactivar +18": "Lock +18",
    "Mostrar portadas": "Show covers",
    "Portadas borrosas": "Blur covers",
    "Control Parental y Categoría Adulto (+18)": "Parental Control & Adult Category (+18)",
    "Marcar todas como leídas": "Mark all as read",
    "Activar Alertas": "Enable Alerts",
    "Probar aviso": "Test alert",
    "Activadas": "Enabled",
    "Pausadas": "Paused",
    "Estrenos": "Releases",
    "Avisos": "Announcements",
    "Soporte": "Support",
    "Términos": "Terms",
    "Privacidad": "Privacy",
    "Seguridad y Gestión de Cuenta": "Security & Account Management",
    "Información de la Cuenta": "Account Information",
    "Personaliza tu perfil, país, idioma, tema y cuentas vinculadas.": "Customize your profile, country, language, theme, and linked accounts.",
    "Cambia entre perfiles, revisa tu historial, Watch Party o descargas sin conexión.": "Switch profiles, check history, Watch Party, or offline downloads.",
    "Filtra el catálogo según los títulos disponibles en tu región.": "Filter the catalog based on titles available in your region.",
    "Se guarda y sincroniza con tu cuenta en la nube.": "Saved and synced to your cloud account.",
    "Guardado en este dispositivo. Inicia sesión para sincronizarlo.": "Saved on this device. Sign in to sync it.",
    "Acceder": "Sign In",
    "Accediendo...": "Signing in...",
    "Conectando...": "Connecting...",
    "Vinculando...": "Linking...",
    "Sin resultados": "No results",
    "navegar": "navigate",
    "abrir": "open",
    "cerrar": "close",
    "resultado": "result",
    "resultados": "results",
    "Película": "Movie",
    "Serie": "Series",
    "Cargando...": "Loading...",
    "Nuevo": "New",
    "Nueva": "New",
    "Perfiles": "Profiles",
    "Configuración": "Settings",
  },
  pt: {
    "Inicio": "Início",
    "Películas": "Filmes",
    "Series": "Séries",
    "Música": "Música",
    "Anime": "Anime",
    "Doramas": "Doramas",
    "Publicaciones": "Publicações",
    "Muro": "Mural",
    "Buscar": "Buscar",
    "Chat": "Chat",
    "Chat y Amigos": "Chat e Amigos",
    "Ajustes": "Configurações",
    "Cuenta": "Conta",
    "Cuentas y Configuración": "Contas e Configurações",
    "Cuenta y Principal": "Conta e Principal",
    "Principal": "Principal",
    "Principal y Perfiles": "Principal e Perfis",
    "Centro StreamFlow": "Central StreamFlow",
    "Abrir Centro StreamFlow": "Abrir Central StreamFlow",
    "País de disponibilidad": "País de disponibilidade",
    "País de Disponibilidad": "País de disponibilidade",
    "Todos los países": "Todos os países",
    "Idioma de la página": "Idioma da página",
    "Traductor integrado de StreamFlow": "Tradutor integrado do StreamFlow",
    "Cambia el idioma de toda la interfaz al instante sin servicios externos.": "Altere o idioma de toda a interface instantaneamente sem serviços externos.",
    "Atajos de teclado": "Atalhos de teclado",
    "Accesos rápidos": "Ações rápidas",
    "Instalar app": "Instalar app",
    "Favoritos": "Favoritos",
    "Notificaciones": "Notificações",
    "Seguridad y Contraseña": "Segurança e Senha",
    "Privacidad y Legal": "Privacidade e Legal",
    "Panel Administrador": "Painel Administrador",
    "Cerrar Sesión": "Sair",
    "Iniciar Sesión": "Entrar",
    "Iniciar sesión": "Entrar",
    "Iniciar sesión con Google": "Entrar com Google",
    "Conectar Google (Navegador seguro)": "Conectar Google (Navegador seguro)",
    "Entrar con Correo": "Entrar com E-mail",
    "Crear Cuenta Nueva": "Criar Nova Conta",
    "Registrarme": "Cadastrar",
    "Vincular con Google": "Vincular com Google",
    "Vinculación con Google": "Vinculação com Google",
    "Completar Vínculo": "Concluir Vínculo",
    "Aplicar Código": "Aplicar Código",
    "Tema de color": "Tema de cores",
    "Cursor personalizable": "Cursor personalizável",
    "Activo": "Ativo",
    "Desactivado": "Desativado",
    "Desactivar cursor": "Desativar cursor",
    "Activar cursor": "Ativar cursor",
    "Correo Electrónico (Privado)": "E-mail (Privado)",
    "Correo verificado": "E-mail verificado",
    "Pendiente de verificación": "Pendente de verificação",
    "Verificar correo": "Verificar e-mail",
    "Comprobar": "Verificar",
    "Código de Amigo": "Código de Amigo",
    "Copiar": "Copiar",
    "Copiado": "Copiado",
    "Copiar UID": "Copiar UID",
    "Guardar Perfil": "Salvar Perfil",
    "Historial": "Histórico",
    "Watch Party": "Watch Party",
    "Sin conexión": "Offline",
    "Recomendados": "Recomendados",
    "Continuar viendo": "Continuar assistindo",
    "Reproducir": "Reproduzir",
    "Escuchar": "Ouvir",
    "Más información": "Mais informações",
    "Ver todo": "Ver tudo",
    "Todo": "Tudo",
    "Tendencias": "Em alta",
    "Recientes": "Recentes",
    "Nuevos lanzamientos": "Novos lançamentos",
    "Destacados": "Destaques",
    "Búsquedas recientes": "Buscas recentes",
    "Limpiar": "Limpar",
    "Sugeridos del catálogo": "Sugestões do catálogo",
    "Preguntar a la IA": "Perguntar à IA",
    "¿Qué veo hoy?": "O que assistir?",
    "Ideas rápidas": "Ideias rápidas",
    "Sugerir": "Sugerir",
    "Buscar títulos, artistas o año...": "Buscar títulos, artistas ou ano...",
    "Busca películas, series, anime, artistas o año...": "Busque filmes, séries, anime, artistas ou ano...",
    "Cerrar": "Fechar",
    "Cancelar": "Cancelar",
    "Guardar": "Salvar",
    "Eliminar": "Excluir",
    "Confirmar": "Confirmar",
    "Aceptar": "Aceitar",
    "Volver": "Voltar",
    "Activar +18": "Ativar +18",
    "Desactivar +18": "Desativar +18",
    "Marcar todas como leídas": "Marcar todas como lidas",
    "Activar Alertas": "Ativar Alertas",
    "Probar aviso": "Testar aviso",
    "Estrenos": "Estreias",
    "Avisos": "Avisos",
    "Soporte": "Suporte",
    "Términos": "Termos",
    "Privacidad": "Privacidade",
    "Película": "Filme",
    "Serie": "Série",
    "Cargando...": "Carregando...",
    "Nuevo": "Novo",
    "Nueva": "Nova",
    "Perfiles": "Perfis",
    "Configuración": "Configurações",
    "Acceder": "Entrar",
    "Información de la Cuenta": "Informações da Conta",
    "Personaliza tu perfil, país, idioma, tema y cuentas vinculadas.": "Personalize seu perfil, país, idioma, tema e contas vinculadas.",
  },
  fr: {
    "Inicio": "Accueil",
    "Películas": "Films",
    "Series": "Séries",
    "Música": "Musique",
    "Anime": "Anime",
    "Doramas": "Dramas",
    "Publicaciones": "Publications",
    "Muro": "Fil",
    "Buscar": "Rechercher",
    "Chat": "Chat",
    "Chat y Amigos": "Chat et Amis",
    "Ajustes": "Paramètres",
    "Cuenta": "Compte",
    "Cuentas y Configuración": "Comptes et Paramètres",
    "Cuenta y Principal": "Compte et Principal",
    "Principal": "Principal",
    "Principal y Perfiles": "Principal et Profils",
    "Centro StreamFlow": "Centre StreamFlow",
    "Abrir Centro StreamFlow": "Ouvrir le Centre StreamFlow",
    "País de disponibilidad": "Pays de disponibilité",
    "País de Disponibilidad": "Pays de disponibilité",
    "Todos los países": "Tous les pays",
    "Idioma de la página": "Langue de la page",
    "Traductor integrado de StreamFlow": "Traducteur intégré StreamFlow",
    "Cambia el idioma de toda la interfaz al instante sin servicios externos.": "Changez la langue de toute l'interface instantanément sans service externe.",
    "Atajos de teclado": "Raccourcis clavier",
    "Accesos rápidos": "Accès rapides",
    "Instalar app": "Installer l'app",
    "Favoritos": "Favoris",
    "Notificaciones": "Notifications",
    "Seguridad y Contraseña": "Sécurité et Mot de passe",
    "Privacidad y Legal": "Confidentialité et Légal",
    "Panel Administrador": "Panneau Admin",
    "Cerrar Sesión": "Déconnexion",
    "Iniciar Sesión": "Connexion",
    "Iniciar sesión": "Connexion",
    "Iniciar sesión con Google": "Se connecter avec Google",
    "Conectar Google (Navegador seguro)": "Connecter Google (Navigateur sécurisé)",
    "Entrar con Correo": "Connexion par e-mail",
    "Crear Cuenta Nueva": "Créer un compte",
    "Registrarme": "S'inscrire",
    "Vincular con Google": "Lier avec Google",
    "Vinculación con Google": "Liaison Google",
    "Completar Vínculo": "Finaliser la liaison",
    "Aplicar Código": "Appliquer le code",
    "Tema de color": "Thème de couleur",
    "Cursor personalizable": "Curseur personnalisable",
    "Activo": "Actif",
    "Desactivado": "Désactivé",
    "Desactivar cursor": "Désactiver le curseur",
    "Activar cursor": "Activer le curseur",
    "Guardar Perfil": "Enregistrer le profil",
    "Historial": "Historique",
    "Sin conexión": "Hors ligne",
    "Recomendados": "Recommandés",
    "Continuar viendo": "Continuer à regarder",
    "Reproducir": "Lire",
    "Escuchar": "Écouter",
    "Más información": "Plus d'infos",
    "Ver todo": "Tout voir",
    "Todo": "Tout",
    "Tendencias": "Tendances",
    "Recientes": "Récents",
    "Búsquedas recientes": "Recherches récentes",
    "Limpiar": "Effacer",
    "Sugeridos del catálogo": "Suggestions du catalogue",
    "Preguntar a la IA": "Demander à l'IA",
    "¿Qué veo hoy?": "Que regarder ?",
    "Buscar títulos, artistas o año...": "Rechercher titres, artistes ou année...",
    "Busca películas, series, anime, artistas o año...": "Rechercher films, séries, anime, artistes ou année...",
    "Cerrar": "Fermer",
    "Cancelar": "Annuler",
    "Guardar": "Enregistrer",
    "Eliminar": "Supprimer",
    "Confirmar": "Confirmer",
    "Aceptar": "Accepter",
    "Volver": "Retour",
    "Película": "Film",
    "Serie": "Série",
    "Cargando...": "Chargement...",
    "Nuevo": "Nouveau",
    "Nueva": "Nouvelle",
    "Perfiles": "Profils",
    "Configuración": "Paramètres",
    "Soporte": "Support",
    "Privacidad": "Confidentialité",
    "Términos": "Conditions",
    "Copiar": "Copier",
    "Copiado": "Copié",
    "Acceder": "Connexion",
  },
  it: {
    "Inicio": "Home",
    "Películas": "Film",
    "Series": "Serie",
    "Música": "Musica",
    "Anime": "Anime",
    "Doramas": "Dorama",
    "Publicaciones": "Post",
    "Muro": "Bacheca",
    "Buscar": "Cerca",
    "Chat": "Chat",
    "Chat y Amigos": "Chat e Amici",
    "Ajustes": "Impostazioni",
    "Cuenta": "Account",
    "Cuentas y Configuración": "Account e Impostazioni",
    "Cuenta y Principal": "Account e Principale",
    "Principal": "Principale",
    "Principal y Perfiles": "Principale e Profili",
    "Centro StreamFlow": "Centro StreamFlow",
    "País de disponibilidad": "Paese di disponibilità",
    "País de Disponibilidad": "Paese di disponibilità",
    "Todos los países": "Tutti i paesi",
    "Idioma de la página": "Lingua della pagina",
    "Traductor integrado de StreamFlow": "Traduttore integrato StreamFlow",
    "Cambia el idioma de toda la interfaz al instante sin servicios externos.": "Cambia istantaneamente la lingua dell'intera interfaccia senza servizi esterni.",
    "Atajos de teclado": "Scorciatoie da tastiera",
    "Accesos rápidos": "Azioni rapide",
    "Instalar app": "Installa app",
    "Favoritos": "Preferiti",
    "Notificaciones": "Notifiche",
    "Seguridad y Contraseña": "Sicurezza e Password",
    "Privacidad y Legal": "Privacy e Legale",
    "Panel Administrador": "Pannello Admin",
    "Cerrar Sesión": "Esci",
    "Iniciar Sesión": "Accedi",
    "Iniciar sesión": "Accedi",
    "Iniciar sesión con Google": "Accedi con Google",
    "Entrar con Correo": "Accedi con Email",
    "Crear Cuenta Nueva": "Crea Nuovo Account",
    "Registrarme": "Registrati",
    "Vincular con Google": "Collega con Google",
    "Tema de color": "Tema colore",
    "Cursor personalizable": "Cursore personalizzabile",
    "Activo": "Attivo",
    "Desactivado": "Disattivato",
    "Guardar Perfil": "Salva Profilo",
    "Historial": "Cronologia",
    "Sin conexión": "Offline",
    "Recomendados": "Consigliati",
    "Continuar viendo": "Continua a guardare",
    "Reproducir": "Riproduci",
    "Escuchar": "Ascolta",
    "Ver todo": "Vedi tutto",
    "Todo": "Tutto",
    "Búsquedas recientes": "Ricerche recenti",
    "Limpiar": "Pulisci",
    "Buscar títulos, artistas o año...": "Cerca titoli, artisti o anno...",
    "Busca películas, series, anime, artistas o año...": "Cerca film, serie, anime, artisti o anno...",
    "Cerrar": "Chiudi",
    "Cancelar": "Annulla",
    "Guardar": "Salva",
    "Eliminar": "Elimina",
    "Película": "Film",
    "Serie": "Serie",
    "Cargando...": "Caricamento...",
    "Nuevo": "Nuovo",
    "Nueva": "Nuova",
    "Perfiles": "Profili",
    "Configuración": "Impostazioni",
    "Copiar": "Copia",
    "Copiado": "Copiato",
    "Acceder": "Accedi",
  },
  de: {
    "Inicio": "Start",
    "Películas": "Filme",
    "Series": "Serien",
    "Música": "Musik",
    "Anime": "Anime",
    "Doramas": "Dramen",
    "Publicaciones": "Beiträge",
    "Muro": "Feed",
    "Buscar": "Suche",
    "Chat": "Chat",
    "Chat y Amigos": "Chat & Freunde",
    "Ajustes": "Einstellungen",
    "Cuenta": "Konto",
    "Cuentas y Configuración": "Konten & Einstellungen",
    "Cuenta y Principal": "Konto & Hauptbereich",
    "Principal": "Hauptbereich",
    "Principal y Perfiles": "Hauptbereich & Profile",
    "Centro StreamFlow": "StreamFlow-Zentrale",
    "País de disponibilidad": "Verfügbarkeitsland",
    "País de Disponibilidad": "Verfügbarkeitsland",
    "Todos los países": "Alle Länder",
    "Idioma de la página": "Seitensprache",
    "Traductor integrado de StreamFlow": "Integrierter StreamFlow-Übersetzer",
    "Cambia el idioma de toda la interfaz al instante sin servicios externos.": "Ändere die gesamte Sprache sofort ohne externe Dienste.",
    "Atajos de teclado": "Tastenkombinationen",
    "Accesos rápidos": "Schnellzugriffe",
    "Instalar app": "App installieren",
    "Favoritos": "Favoriten",
    "Notificaciones": "Benachrichtigungen",
    "Seguridad y Contraseña": "Sicherheit & Passwort",
    "Privacidad y Legal": "Datenschutz & Rechtliches",
    "Panel Administrador": "Admin-Bereich",
    "Cerrar Sesión": "Abmelden",
    "Iniciar Sesión": "Anmelden",
    "Iniciar sesión": "Anmelden",
    "Iniciar sesión con Google": "Mit Google anmelden",
    "Entrar con Correo": "Mit E-Mail anmelden",
    "Crear Cuenta Nueva": "Neues Konto erstellen",
    "Registrarme": "Registrieren",
    "Vincular con Google": "Mit Google verknüpfen",
    "Tema de color": "Farbthema",
    "Cursor personalizable": "Benutzerdefinierter Cursor",
    "Activo": "Aktiv",
    "Desactivado": "Deaktiviert",
    "Guardar Perfil": "Profil speichern",
    "Historial": "Verlauf",
    "Sin conexión": "Offline",
    "Recomendados": "Empfohlen",
    "Continuar viendo": "Weiterschauen",
    "Reproducir": "Abspielen",
    "Escuchar": "Anhören",
    "Ver todo": "Alle ansehen",
    "Todo": "Alle",
    "Búsquedas recientes": "Letzte Suchen",
    "Limpiar": "Löschen",
    "Buscar títulos, artistas o año...": "Titel, Künstler oder Jahr suchen...",
    "Busca películas, series, anime, artistas o año...": "Filme, Serien, Anime, Künstler oder Jahr suchen...",
    "Cerrar": "Schließen",
    "Cancelar": "Abbrechen",
    "Guardar": "Speichern",
    "Eliminar": "Entfernen",
    "Película": "Film",
    "Serie": "Serie",
    "Cargando...": "Lädt...",
    "Nuevo": "Neu",
    "Nueva": "Neu",
    "Perfiles": "Profile",
    "Configuración": "Einstellungen",
    "Copiar": "Kopieren",
    "Copiado": "Kopiert",
    "Acceder": "Anmelden",
  },
};

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "CODE", "KBD", "SVG"]);
const TRANSLATED_ATTRS = ["placeholder", "title", "aria-label"] as const;

const originalTextNodes = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Partial<Record<(typeof TRANSLATED_ATTRS)[number], string>>>();
let observer: MutationObserver | null = null;
let applyTimer: number | null = null;
let currentLang: AppLanguage = "es";

export function translatePhrase(raw: string, lang: AppLanguage): string {
  if (lang === "es" || !raw) return raw;
  const dict = DICTIONARY[lang];
  if (!dict) return raw;

  const trimmed = raw.trim();
  if (!trimmed) return raw;

  // Direct exact match
  if (dict[trimmed]) {
    return raw.replace(trimmed, dict[trimmed]);
  }

  // Match compound strings separated by " · "
  if (trimmed.includes(" · ")) {
    const parts = trimmed.split(" · ");
    let changed = false;
    const mapped = parts.map((p) => {
      const k = p.trim();
      if (dict[k]) {
        changed = true;
        return dict[k];
      }
      return p;
    });
    if (changed) {
      return raw.replace(trimmed, mapped.join(" · "));
    }
  }

  // Match numeric suffix e.g. "3 resultados"
  const numMatch = trimmed.match(/^(\d+)\s+(resultado|resultados)$/);
  if (numMatch && dict[numMatch[2]]) {
    return raw.replace(trimmed, `${numMatch[1]} ${dict[numMatch[2]]}`);
  }

  return raw;
}

function shouldSkipElement(el: Element | null): boolean {
  let cursor = el;
  while (cursor) {
    if (SKIP_TAGS.has(cursor.tagName)) return true;
    if (cursor.getAttribute("data-no-translate") === "true") return true;
    cursor = cursor.parentElement;
  }
  return false;
}

function applyTranslationToSubtree(root: Node, lang: AppLanguage): void {
  if (typeof document === "undefined") return;

  // Translate element attributes
  if (root instanceof Element && !shouldSkipElement(root)) {
    translateElementAttrs(root, lang);
  }
  if (root instanceof Element || root instanceof Document) {
    const attrEls = root.querySelectorAll("[placeholder],[title],[aria-label]");
    attrEls.forEach((el) => {
      if (!shouldSkipElement(el)) translateElementAttrs(el, lang);
    });
  }

  // Translate text nodes
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    const parent = textNode.parentElement;
    if (parent && !shouldSkipElement(parent)) {
      if (!originalTextNodes.has(textNode)) {
        originalTextNodes.set(textNode, textNode.nodeValue || "");
      }
      const source = originalTextNodes.get(textNode) || "";
      const next = lang === "es" ? source : translatePhrase(source, lang);
      if (textNode.nodeValue !== next) {
        textNode.nodeValue = next;
      }
    }
    node = walker.nextNode();
  }
}

function translateElementAttrs(el: Element, lang: AppLanguage): void {
  let saved = originalAttrs.get(el);
  if (!saved) {
    saved = {};
    originalAttrs.set(el, saved);
  }
  for (const attr of TRANSLATED_ATTRS) {
    const val = el.getAttribute(attr);
    if (val === null) continue;
    if (saved[attr] === undefined) {
      saved[attr] = val;
    }
    const base = saved[attr] ?? val;
    const next = lang === "es" ? base : translatePhrase(base, lang);
    if (val !== next) {
      el.setAttribute(attr, next);
    }
  }
}

export function getAppLanguage(): AppLanguage {
  if (typeof window === "undefined") return "es";
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY) as AppLanguage | null;
    if (saved && VALID_LANGS.has(saved)) return saved;
  } catch {
    // ignore
  }
  return "es";
}

function scheduleApply(lang: AppLanguage): void {
  if (typeof window === "undefined") return;
  if (applyTimer !== null) {
    window.clearTimeout(applyTimer);
  }
  applyTimer = window.setTimeout(() => {
    applyTimer = null;
    applyTranslationToSubtree(document.body, lang);
  }, 40);
}

function ensureObserver(): void {
  if (typeof window === "undefined" || observer) return;
  observer = new MutationObserver(() => {
    if (currentLang === "es") return;
    scheduleApply(currentLang);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}

export function applyDomTranslation(lang: AppLanguage): void {
  if (typeof document === "undefined") return;
  currentLang = lang;
  document.documentElement.lang = lang;
  applyTranslationToSubtree(document.body, lang);
  ensureObserver();
}

export function setAppLanguage(lang: AppLanguage): void {
  const safe: AppLanguage = VALID_LANGS.has(lang) ? lang : "es";
  try {
    localStorage.setItem(LANG_STORAGE_KEY, safe);
  } catch {
    // ignore
  }
  applyDomTranslation(safe);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<AppLanguage>(LANG_EVENT, { detail: safe }));
  }
}

export function initAppLanguage(): void {
  const lang = getAppLanguage();
  currentLang = lang;
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
    if (lang !== "es") {
      setTimeout(() => applyDomTranslation(lang), 0);
    }
    ensureObserver();
  }
}

export function useAppLanguage(): {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: (spanishText: string) => string;
} {
  const [language, setLangState] = useState<AppLanguage>(() => getAppLanguage());

  useEffect(() => {
    const handler = (e: Event) => {
      const next = (e as CustomEvent<AppLanguage>).detail || getAppLanguage();
      setLangState(next);
    };
    window.addEventListener(LANG_EVENT, handler);
    return () => window.removeEventListener(LANG_EVENT, handler);
  }, []);

  return {
    language,
    setLanguage: setAppLanguage,
    t: (spanishText: string) => translatePhrase(spanishText, language),
  };
}
