import { isDeveloperOrigin } from './dev-mode';

type ThemePreference = 'auto' | 'light' | 'dark';
type ResolvedTheme = 'light' | 'dark';
type LanguageCode = 'en' | 'zh-Hant' | 'zh-Hans' | 'ja';
type RequestedLanguage = LanguageCode | 'auto';
type TranslationMap = Record<string, string>;

interface ApplyThemeOptions {
    persist?: boolean;
}

interface DropdownOpenOptions {
    pin?: boolean;
}

interface DropdownCloseOptions {
    returnFocus?: boolean;
    suppressHoverOrFocus?: boolean;
}

interface LanguageDropdownController {
    close: (options?: DropdownCloseOptions) => void;
}

interface DrawerOpenOptions {
    byKeyboard?: boolean;
    restoreFocus?: boolean;
}

interface BasicServerInfo {
    ign?: string;
    id?: string;
}

interface BasicProfileData {
    profile?: {
        asiaServer?: BasicServerInfo;
        chinaServer?: BasicServerInfo;
    };
}

function getConfiguredDefaultTheme(): string {
    return typeof window.__IDV_DEFAULT_THEME__ === 'string'
        ? window.__IDV_DEFAULT_THEME__
        : 'auto';
}

function onDomReady(callback: () => void): void {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', callback, { once: true });
    } else {
        callback();
    }
}

const THEME_STORAGE_KEY = 'identityv-theme';
const THEME_LABELS: Record<ThemePreference, string> = {
    auto: 'Auto',
    light: 'Light',
    dark: 'Dark'
};
const THEME_SEQUENCE: readonly ThemePreference[] = ['auto', 'light', 'dark'];

let currentThemePreference: ThemePreference = 'auto';
let themeMediaQuery: MediaQueryList | null = null;
let themeMediaListener: (() => void) | null = null;
const I18N_ASSET_URLS: Record<LanguageCode, string> = {
    en: '/idv_assets/idv_en.json',
    'zh-Hant': '/idv_assets/idv_zh_Hant.json',
    'zh-Hans': '/idv_assets/idv_zh_Hans.json',
    ja: '/idv_assets/idv_ja.json'
};
const I18N_LANGUAGE_ALIASES: Record<string, LanguageCode> = {
    en: 'en',
    'zh-tw': 'zh-Hant',
    'zh-hant': 'zh-Hant',
    'zh-hk': 'zh-Hant',
    'zh-mo': 'zh-Hant',
    'zh-cn': 'zh-Hans',
    'zh-hans': 'zh-Hans',
    'zh-sg': 'zh-Hans',
    ja: 'ja',
    'ja-jp': 'ja'
};
let translationCache: Partial<Record<LanguageCode, TranslationMap>> = {};
let activeLanguage: LanguageCode = 'en';
let languageRequestId = 0;
const BASIC_PROFILE_DATA_URL = '/idv_assets/idv_basic_data.json';
let basicProfileDataCache: BasicProfileData | null = null;

function normalizeThemePreference(value: string | null | undefined): ThemePreference {
    return value === 'light' || value === 'dark' ? value : 'auto';
}

function readStoredLanguagePreference(): string | null {
    try {
        return localStorage.getItem('identityv-lang');
    } catch (error) {
        return null;
    }
}

function readStoredThemePreference(): string | null {
    try {
        return localStorage.getItem(THEME_STORAGE_KEY);
    } catch (error) {
        return null;
    }
}

function getInitialThemePreference(): ThemePreference {
    const storedPreference = readStoredThemePreference();
    if (storedPreference !== null) {
        return normalizeThemePreference(storedPreference);
    }

    return normalizeThemePreference(getConfiguredDefaultTheme());
}

function getSystemThemePreference(): ResolvedTheme {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveEffectiveTheme(preference: ThemePreference): ResolvedTheme {
    const selectedPreference = normalizeThemePreference(preference);
    return selectedPreference === 'auto' ? getSystemThemePreference() : selectedPreference;
}

function getNextThemePreference(preference: ThemePreference): ThemePreference {
    const selectedPreference = normalizeThemePreference(preference);
    const currentIndex = THEME_SEQUENCE.indexOf(selectedPreference);
    return THEME_SEQUENCE[(currentIndex + 1) % THEME_SEQUENCE.length];
}

function persistThemePreference(preference: ThemePreference): void {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, normalizeThemePreference(preference));
    } catch (error) {
        // Ignore storage failures; the page still works without persistence.
    }
}

function getLocalizedString(key: string, fallback = ''): string {
    const translations = translationCache[activeLanguage];
    if (translations && typeof translations[key] === 'string') {
        return translations[key];
    }

    return fallback;
}

function getLocalizedThemeLabel(preference: ThemePreference): string {
    return getLocalizedString(`theme_${preference}`, THEME_LABELS[preference] || preference);
}

function syncThemeController(preference: ThemePreference): void {
    const selectedPreference = normalizeThemePreference(preference);
    const themeTrigger = document.getElementById('theme-toggle-trigger');
    const themeSelect = document.getElementById('settings-theme-select') as HTMLSelectElement | null;
    const translations = translationCache[activeLanguage];
    const themeTitle = translations && typeof translations.theme_toggle === 'string'
        ? translations.theme_toggle
        : 'Theme';
    const activeLabel = getLocalizedThemeLabel(selectedPreference);

    if (themeTrigger) {
        themeTrigger.setAttribute('aria-label', `${themeTitle}: ${activeLabel}`);
        themeTrigger.setAttribute('data-theme-state', selectedPreference);
    }

    if (themeSelect && themeSelect.value !== selectedPreference) {
        themeSelect.value = selectedPreference;
    }
}

const THEME_TRANSITION_PROPERTIES = new Set([
    'color',
    'background-color',
    'border-color',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    'outline-color',
    'text-decoration-color',
    'caret-color',
    'box-shadow',
    'fill',
    'stroke'
]);

function finishThemeTransitions(): void {
    if (typeof document.getAnimations !== 'function' || typeof CSSTransition !== 'function') {
        return;
    }

    for (const animation of document.getAnimations()) {
        if (!(animation instanceof CSSTransition)) {
            continue;
        }
        if (!THEME_TRANSITION_PROPERTIES.has(animation.transitionProperty)) {
            continue;
        }
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
        if (target instanceof Element && target.closest('nav')) {
            continue;
        }
        animation.finish();
    }
}

function applyThemePreference(preference: string | null | undefined, options: ApplyThemeOptions = {}): void {
    const selectedPreference = normalizeThemePreference(preference);
    const resolvedPreference = resolveEffectiveTheme(selectedPreference);
    const root = document.documentElement;
    const previousResolved = root.getAttribute('data-theme');
    const isThemeChanging = previousResolved !== null && previousResolved !== resolvedPreference;

    root.setAttribute('data-theme', resolvedPreference);
    root.style.colorScheme = resolvedPreference;
    currentThemePreference = selectedPreference;

    if (isThemeChanging) {
        finishThemeTransitions();
    }

    if (options.persist) {
        persistThemePreference(selectedPreference);
    }

    syncThemeController(selectedPreference);
}

function syncThemePreferenceFromMediaQuery() {
    if (currentThemePreference !== 'auto') {
        return;
    }

    applyThemePreference('auto');
}

function bindSystemThemeListener() {
    if (themeMediaQuery) {
        return;
    }

    themeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    themeMediaListener = syncThemePreferenceFromMediaQuery;

    if (typeof themeMediaQuery.addEventListener === 'function') {
        themeMediaQuery.addEventListener('change', themeMediaListener);
    } else if (typeof themeMediaQuery.addListener === 'function') {
        themeMediaQuery.addListener(themeMediaListener);
    }
}

function initThemeController() {
    const themeTrigger = document.getElementById('theme-toggle-trigger');

    applyThemePreference(getInitialThemePreference());
    bindSystemThemeListener();

    if (themeTrigger) {
        themeTrigger.addEventListener('click', () => {
            const nextPreference = getNextThemePreference(currentThemePreference);
            applyThemePreference(nextPreference, { persist: true });
        });
    }

    window.addEventListener('storage', event => {
        if (event.key === THEME_STORAGE_KEY || event.key === null) {
            applyThemePreference(getInitialThemePreference());
        }
    });
}

function setLocalizedTextNode(element: Element | null, value: string): void {
    if (!element) {
        return;
    }

    if (element.tagName && element.tagName.toLowerCase() === 'title') {
        element.textContent = value;
        document.title = value;
        return;
    }

    const textNodes = Array.from(element.childNodes).filter((node): node is Text => node.nodeType === Node.TEXT_NODE);
    const contentTextNodes = textNodes.filter(node => (node.textContent ?? '').trim().length > 0);

    if (element.childElementCount > 0) {
        if (contentTextNodes.length === 0) {
            return;
        }

        const targetNode = contentTextNodes[contentTextNodes.length - 1];
        const originalText = targetNode.textContent ?? '';
        const leadingWhitespace = originalText.match(/^\s*/)?.[0] ?? '';
        const trailingWhitespace = originalText.match(/\s*$/)?.[0] ?? '';
        targetNode.textContent = `${leadingWhitespace}${value}${trailingWhitespace}`;
        return;
    }

    element.textContent = value;
}

const i18nSlotTemplates = new WeakMap<Element, Map<string, Node>>();

function getSlotTemplates(element: Element): Map<string, Node> {
    let templates = i18nSlotTemplates.get(element);
    if (!templates) {
        templates = new Map<string, Node>();
        element.querySelectorAll('[data-i18n-slot]').forEach(slotEl => {
            const name = slotEl.getAttribute('data-i18n-slot');
            if (name) {
                templates!.set(name, slotEl.cloneNode(false));
            }
        });
        i18nSlotTemplates.set(element, templates);
    }
    return templates;
}

function setLocalizedSlots(element: Element, templateString: string): void {
    const templates = getSlotTemplates(element);
    const fragment = document.createDocumentFragment();
    const tokenRegex = /<([a-zA-Z0-9_-]+)>([\s\S]*?)<\/\1>/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(templateString)) !== null) {
        if (match.index > lastIndex) {
            fragment.appendChild(document.createTextNode(templateString.slice(lastIndex, match.index)));
        }

        const [, slotName, slotText] = match;
        const templateNode = templates.get(slotName);
        if (templateNode) {
            const clone = templateNode.cloneNode(false);
            clone.textContent = slotText;
            fragment.appendChild(clone);
        } else {
            fragment.appendChild(document.createTextNode(slotText));
        }

        lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < templateString.length) {
        fragment.appendChild(document.createTextNode(templateString.slice(lastIndex)));
    }

    element.replaceChildren(fragment);
}

function normalizeLanguageCode(languageCode: string | null | undefined): RequestedLanguage {
    if (!languageCode) {
        return 'en';
    }

    if (languageCode === 'auto') {
        return 'auto';
    }

    const normalized = (languageCode || 'en').toLowerCase();
    return I18N_LANGUAGE_ALIASES[normalized] || 'en';
}

function getLanguageAssetUrl(languageCode: LanguageCode): string {
    return I18N_ASSET_URLS[languageCode] || I18N_ASSET_URLS.en;
}

function detectBrowserLanguage(): LanguageCode {
    const candidates: string[] = [];

    if (Array.isArray(navigator.languages)) {
        candidates.push(...navigator.languages);
    }
    if (navigator.language) {
        candidates.push(navigator.language);
    }

    for (const candidate of candidates) {
        const normalized = String(candidate || '').toLowerCase();
        if (!normalized) {
            continue;
        }

        if (normalized.startsWith('zh')) {
            if (normalized.includes('hant') || normalized.includes('tw') || normalized.includes('hk') || normalized.includes('mo')) {
                return 'zh-Hant';
            }

            if (normalized.includes('hans') || normalized.includes('cn') || normalized.includes('sg')) {
                return 'zh-Hans';
            }
        }

        if (normalized.startsWith('ja')) {
            return 'ja';
        }

        if (normalized.startsWith('en')) {
            return 'en';
        }
    }

    return 'en';
}

function applyLanguage(languageCode: LanguageCode): void {
    const translations = translationCache[languageCode];

    if (!translations || Object.keys(translations).length === 0) {
        return;
    }

    document.documentElement.lang = languageCode;
    document.documentElement.dir = 'ltr';

    document.querySelectorAll('[data-i18n]').forEach(element => {
        const key = element.getAttribute('data-i18n');
        if (!key) {
            return;
        }
        const value = translations[key];

        if (typeof value !== 'string') {
            return;
        }

        if (element.id === 'theme-toggle-trigger') {
            return;
        }

        setLocalizedTextNode(element, value);
    });

    document.querySelectorAll('[data-i18n-slots]').forEach(element => {
        const key = element.getAttribute('data-i18n-slots');
        if (!key) {
            return;
        }
        const value = translations[key];

        if (typeof value === 'string') {
            setLocalizedSlots(element, value);
        }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
        const key = element.getAttribute('data-i18n-placeholder');
        if (!key) {
            return;
        }
        const value = translations[key];

        if (typeof value === 'string') {
            element.setAttribute('placeholder', value);
        }
    });

    document.querySelectorAll('[data-i18n-aria-label]').forEach(element => {
        if (element.id === 'theme-toggle-trigger') {
            return;
        }

        const key = element.getAttribute('data-i18n-aria-label');
        if (!key) {
            return;
        }
        const value = translations[key];

        if (typeof value === 'string') {
            element.setAttribute('aria-label', value);
        }
    });

    document.querySelectorAll('[data-i18n-tip]').forEach(element => {
        const key = element.getAttribute('data-i18n-tip');
        if (!key) {
            return;
        }
        const value = translations[key];

        if (typeof value === 'string') {
            element.setAttribute('data-tip', value);
        }
    });

    syncActiveLanguageOption(languageCode);
    syncThemeController(currentThemePreference);
}

function syncActiveLanguageOption(languageCode: string): void {
    const normalizedActive = normalizeLanguageCode(languageCode);

    document.querySelectorAll('#language-dropdown [data-lang]').forEach(link => {
        const optionLanguage = normalizeLanguageCode(link.getAttribute('data-lang'));
        if (optionLanguage === normalizedActive) {
            link.setAttribute('aria-current', 'true');
        } else {
            link.removeAttribute('aria-current');
        }
    });
}

async function loadLanguage(languageCode: string): Promise<void> {
    const requestId = ++languageRequestId;
    const requestedLanguage = normalizeLanguageCode(languageCode);
    const normalizedLanguage: LanguageCode = requestedLanguage === 'auto' ? detectBrowserLanguage() : requestedLanguage;

    try {
        if (!translationCache[normalizedLanguage]) {
            const assetUrl = getLanguageAssetUrl(normalizedLanguage);
            const response = await fetch(assetUrl);
            if (!response.ok) {
                throw new Error(`Failed to load ${assetUrl}: ${response.status}`);
            }

            translationCache[normalizedLanguage] = await response.json() as TranslationMap;
        }

        if (requestId !== languageRequestId) {
            return;
        }

        document.documentElement.lang = normalizedLanguage;
        document.documentElement.dir = 'ltr';
        activeLanguage = normalizedLanguage;
        applyLanguage(normalizedLanguage);
    } catch (error) {
        console.warn(`Localization asset unavailable for ${normalizedLanguage}; using HTML fallback text.`, error);

        if (requestId !== languageRequestId) {
            return;
        }

        if (normalizedLanguage !== 'en') {
            return loadLanguage('en');
        }
    }
}

function handleLanguageMenuClick(event: MouseEvent): void {
    const link = event.currentTarget as HTMLElement | null;
    if (!link) {
        return;
    }
    const selectedLanguage = normalizeLanguageCode(link.getAttribute('data-lang'));
    const isKeyboardActivation = event.detail === 0;

    event.preventDefault();
    try {
        localStorage.setItem('identityv-lang', selectedLanguage);
    } catch (error) {
        // Ignore storage failures; the language still applies for this session.
    }
    const langSelect = document.getElementById('settings-language-select') as HTMLSelectElement | null;
    if (langSelect) {
        langSelect.value = selectedLanguage;
    }
    loadLanguage(selectedLanguage);

    closeLanguageDropdown({ returnFocus: isKeyboardActivation });
    if (!isKeyboardActivation && typeof link.blur === 'function') {
        link.blur();
    }
}

let languageDropdownController: LanguageDropdownController | null = null;

function closeLanguageDropdown(options?: DropdownCloseOptions): void {
    if (!languageDropdownController) {
        return;
    }

    languageDropdownController.close(options);
}

function initLanguageDropdownController(): void {
    const dropdown = document.getElementById('language-dropdown');
    const trigger = document.getElementById('language-dropdown-trigger');
    const menu = dropdown ? dropdown.querySelector('.dropdown-content') : null;

    if (!dropdown || !trigger || !menu) {
        return;
    }

    const menuLinks = Array.from(menu.querySelectorAll<HTMLElement>('[data-lang]'));

    const isTouchLike =
        window.matchMedia('(hover: none)').matches ||
        window.matchMedia('(pointer: coarse)').matches ||
        navigator.maxTouchPoints > 0;

    const isMenuOpen = () => trigger.getAttribute('aria-expanded') === 'true';

    const open = ({ pin = true }: DropdownOpenOptions = {}) => {
        dropdown.classList.remove('dropdown-close');
        if (pin) {
            dropdown.classList.add('dropdown-open');
        }
        trigger.setAttribute('aria-expanded', 'true');
    };

    const close = ({ returnFocus = false, suppressHoverOrFocus = true }: DropdownCloseOptions = {}) => {
        dropdown.classList.remove('dropdown-open');
        if (suppressHoverOrFocus) {
            dropdown.classList.add('dropdown-close');
        } else {
            dropdown.classList.remove('dropdown-close');
        }
        trigger.setAttribute('aria-expanded', 'false');

        if (returnFocus && typeof trigger.focus === 'function') {
            trigger.focus({ preventScroll: true });
        }
    };

    languageDropdownController = {
        close
    };

    if (isTouchLike) {
        dropdown.classList.remove('dropdown-hover');
    } else {
        dropdown.addEventListener('mouseenter', () => {
            open({ pin: false });
        });

        dropdown.addEventListener('mouseleave', () => {
            if (!dropdown.classList.contains('dropdown-open') && !dropdown.contains(document.activeElement)) {
                close({ suppressHoverOrFocus: false });
            }
        });
    }

    trigger.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();

        const isKeyboardActivation = event.detail === 0;
        const shouldClose = dropdown.classList.contains('dropdown-open') ||
            (isKeyboardActivation && !isTouchLike && isMenuOpen() && !dropdown.classList.contains('dropdown-close'));

        if (shouldClose) {
            close({ suppressHoverOrFocus: true });
            if (!isKeyboardActivation && typeof trigger.blur === 'function') {
                trigger.blur();
            }
        } else {
            open({ pin: true });
        }
    });

    dropdown.addEventListener('focusin', () => {
        if (!isTouchLike && !dropdown.classList.contains('dropdown-close')) {
            trigger.setAttribute('aria-expanded', 'true');
        }
    });

    dropdown.addEventListener('focusout', event => {
        if (!(event.relatedTarget instanceof Node) || !dropdown.contains(event.relatedTarget)) {
            const keepSuppressed = dropdown.classList.contains('dropdown-close') && dropdown.matches(':hover');
            close({ suppressHoverOrFocus: keepSuppressed });
        }
    });

    dropdown.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            if (isMenuOpen() || dropdown.contains(document.activeElement)) {
                event.preventDefault();
                close({ returnFocus: true, suppressHoverOrFocus: true });
            }
            return;
        }

        if (menuLinks.length === 0) {
            return;
        }

        const currentIndex = document.activeElement instanceof HTMLElement
            ? menuLinks.indexOf(document.activeElement)
            : -1;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (!isMenuOpen()) {
                open({ pin: true });
            }
            const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % menuLinks.length;
            menuLinks[nextIndex].focus();
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (!isMenuOpen()) {
                open({ pin: true });
            }
            const prevIndex = currentIndex <= 0 ? menuLinks.length - 1 : currentIndex - 1;
            menuLinks[prevIndex].focus();
        } else if (event.key === 'Home' && currentIndex !== -1) {
            event.preventDefault();
            menuLinks[0].focus();
        } else if (event.key === 'End' && currentIndex !== -1) {
            event.preventDefault();
            menuLinks[menuLinks.length - 1].focus();
        }
    });

    const outsideHandler = (event: Event) => {
        if (isMenuOpen() && event.target instanceof Node && !dropdown.contains(event.target)) {
            close({ suppressHoverOrFocus: false });
        }
    };

    if ('PointerEvent' in window) {
        document.addEventListener('pointerdown', outsideHandler, true);
    } else {
        document.addEventListener('touchstart', outsideHandler, true);
        document.addEventListener('mousedown', outsideHandler, true);
    }

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && isMenuOpen()) {
            const wasInside = dropdown.contains(document.activeElement);
            close({ returnFocus: wasInside, suppressHoverOrFocus: true });
        }
    });

    window.addEventListener('pagehide', () => close({ suppressHoverOrFocus: false }));
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && isMenuOpen()) {
            close({ suppressHoverOrFocus: false });
        }
    });
}

function applyBasicProfileData(profileData: BasicProfileData | null): void {
    if (!profileData?.profile) {
        return;
    }

    const asiaServer = profileData.profile.asiaServer;
    const chinaServer = profileData.profile.chinaServer;

    const asiaIgnElement = document.getElementById('asia-server-ign');
    const asiaIdElement = document.getElementById('asia-server-id');
    const asiaCopyButton = document.getElementById('asia-server-copy');
    const chinaIgnElement = document.getElementById('china-server-ign');
    const chinaIdElement = document.getElementById('china-server-id');
    const chinaCopyButton = document.getElementById('china-server-copy');

    if (asiaIgnElement && typeof asiaServer?.ign === 'string') {
        asiaIgnElement.textContent = asiaServer.ign;
    }
    if (asiaIdElement && typeof asiaServer?.id === 'string') {
        asiaIdElement.textContent = asiaServer.id;
    }
    if (asiaCopyButton && typeof asiaServer?.id === 'string') {
        asiaCopyButton.setAttribute('data-copy-id', asiaServer.id);
    }

    if (chinaIgnElement && typeof chinaServer?.ign === 'string') {
        chinaIgnElement.textContent = chinaServer.ign;
    }
    if (chinaIdElement && typeof chinaServer?.id === 'string') {
        chinaIdElement.textContent = chinaServer.id;
    }
    if (chinaCopyButton && typeof chinaServer?.id === 'string') {
        chinaCopyButton.setAttribute('data-copy-id', chinaServer.id);
    }
}

async function loadBasicProfileData() {
    try {
        if (!basicProfileDataCache) {
            const response = await fetch(BASIC_PROFILE_DATA_URL);

            if (!response.ok) {
                throw new Error(`Failed to load ${BASIC_PROFILE_DATA_URL}: ${response.status}`);
            }

            basicProfileDataCache = await response.json() as BasicProfileData;
        }

        applyBasicProfileData(basicProfileDataCache);
    } catch (error) {
        console.warn('Basic profile data unavailable; keeping the HTML fallback values.', error);
    }
}
let AUTO_DETECT_DEV_MODE = true; // Set to false to disable auto-detection of developer mode

// Drawer close on internal link click
onDomReady(() => {
    initThemeController();
    initLanguageDropdownController();
    const savedLang = readStoredLanguagePreference() || 'auto';
    loadLanguage(savedLang);
    loadBasicProfileData();
    initSettingsModal();
});

function initSettingsModal(): void {
    const modal = document.getElementById('settings-modal') as HTMLDialogElement | null;
    const themeSelect = document.getElementById('settings-theme-select') as HTMLSelectElement | null;
    const langSelect = document.getElementById('settings-language-select') as HTMLSelectElement | null;
    const clearBtn = document.getElementById('settings-clear-btn');
    
    const testConnBtn = document.getElementById('settings-connectivity-btn');
    const testConnResult = document.getElementById('settings-connectivity-result');
    
    if (!modal) return;

    // Sync state when modal opens
    const modalTrigger = document.getElementById('settings-modal-trigger');
    if (modalTrigger) {
        modalTrigger.addEventListener('click', (e) => {
            e.preventDefault();
            if (modal) modal.showModal();
            
            if (themeSelect) themeSelect.value = currentThemePreference;
            if (langSelect) {
                let storedLang = null;
                try {
                    storedLang = localStorage.getItem('identityv-lang');
                } catch (error) {
                    storedLang = null;
                }
                langSelect.value = storedLang || 'auto';
            }
        });
    }

    // Theme Change
    if (themeSelect) {
        themeSelect.addEventListener('change', (e) => {
            const target = e.target as HTMLSelectElement;
            applyThemePreference(target.value, { persist: true });
        });
    }

    // Language Change
    if (langSelect) {
        langSelect.addEventListener('change', (e) => {
            const val = (e.target as HTMLSelectElement).value;
            try {
                if (val === 'auto') {
                    localStorage.removeItem('identityv-lang');
                } else {
                    localStorage.setItem('identityv-lang', val);
                }
            } catch (error) {
                // Ignore storage errors; language still updates for this session.
            }
            loadLanguage(val);
        });
    }

    // Clear Settings
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            try {
                localStorage.removeItem(THEME_STORAGE_KEY);
                localStorage.removeItem('identityv-lang');
            } catch (error) {
                // Ignore storage errors and still reset in-memory preferences.
            }
            
            // Re-apply defaults
            const fallbackTheme = normalizeThemePreference(getConfiguredDefaultTheme());
            applyThemePreference(fallbackTheme, { persist: false });
            loadLanguage('auto');
            
            if (themeSelect) themeSelect.value = fallbackTheme;
            if (langSelect) langSelect.value = 'auto';
        });
    }

    // Test Connectivity
    if (testConnBtn && testConnResult) {
        testConnBtn.addEventListener('click', async () => {
            testConnResult.classList.remove('hidden', 'text-accent-green', 'text-accent-red');
            testConnResult.textContent = 'Testing...';
            try {
                const startTime = performance.now();
                await fetch('https://api.ujayden.com/generate_204', { mode: 'no-cors', cache: 'no-store' });
                const endTime = performance.now();
                const latency = Math.round(endTime - startTime);
                // no-cors will return an opaque response with status 0, which means it reached the server
                testConnResult.classList.add('text-accent-green');
                testConnResult.textContent = `Connection Successful! (${latency}ms)`;
            } catch (err) {
                testConnResult.classList.add('text-accent-red');
                testConnResult.textContent = 'Connection Failed.';
            }
        });
    }
}

onDomReady(() => {
    document.querySelectorAll<HTMLElement>('[data-lang]').forEach(link => {
        link.addEventListener('click', handleLanguageMenuClick);
    });
});

onDomReady(() => {
    const drawerLinks = document.querySelectorAll<HTMLAnchorElement>('.drawer-side .menu a');
    const drawerToggle = document.getElementById('drawer-toggle') as HTMLInputElement | null;
    const drawerBtn = document.getElementById('drawer-open-btn');
    const drawerCloseBtn = document.getElementById('drawer-close-btn');
    const drawerNav = document.getElementById('drawer-nav');
    const drawerContent = document.querySelector<HTMLElement>('.drawer-content');

    if (!drawerToggle) {
        return;
    }

    let openedByKeyboard = false;
    let skipFocusReturnOnClose = false;

    const syncDrawerState = () => {
        const isOpen = drawerToggle.checked;

        if (drawerBtn) {
            drawerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }

        if (drawerContent) {
            drawerContent.inert = isOpen;
        }

        if (isOpen) {
            const focusTarget = openedByKeyboard
                ? (drawerNav?.querySelector<HTMLElement>('a, button, [tabindex="0"]') || drawerNav)
                : drawerNav;

            if (focusTarget && typeof focusTarget.focus === 'function') {
                requestAnimationFrame(() => {
                    focusTarget.focus({ preventScroll: true });
                });
            }
            openedByKeyboard = false;
        } else {
            const shouldRestoreFocus = !skipFocusReturnOnClose;
            skipFocusReturnOnClose = false;

            if (shouldRestoreFocus && drawerBtn && typeof drawerBtn.focus === 'function') {
                const settingsModal = document.getElementById('settings-modal') as HTMLDialogElement | null;
                if (!settingsModal?.open) {
                    drawerBtn.focus({ preventScroll: true });
                }
            }
        }
    };

    const setDrawerOpen = (isOpen: boolean, { byKeyboard = false, restoreFocus = true }: DrawerOpenOptions = {}) => {
        if (drawerToggle.checked === isOpen) {
            return;
        }
        openedByKeyboard = isOpen && byKeyboard;
        skipFocusReturnOnClose = !isOpen && !restoreFocus;
        drawerToggle.checked = isOpen;
        syncDrawerState();
    };

    drawerToggle.addEventListener('change', syncDrawerState);

    if (drawerBtn) {
        drawerBtn.addEventListener('click', (event) => {
            const isKeyboardActivation = event.detail === 0;
            setDrawerOpen(!drawerToggle.checked, { byKeyboard: isKeyboardActivation });
        });
    }

    if (drawerCloseBtn) {
        drawerCloseBtn.addEventListener('click', () => {
            setDrawerOpen(false, { restoreFocus: true });
        });
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && drawerToggle.checked) {
            event.preventDefault();
            setDrawerOpen(false, { restoreFocus: true });
        }
    });

    if (drawerLinks.length > 0) {
        drawerLinks.forEach(link => {
            const href = link.getAttribute('href');
            if (href && (href.startsWith('#') || href === '/')) {
                link.addEventListener('click', () => {
                    setDrawerOpen(false, { restoreFocus: false });
                });
            }
        });
    }

    const backToTopBtn = document.getElementById('back-to-top-btn');
    if (backToTopBtn) {
        backToTopBtn.addEventListener('click', () => {
            setDrawerOpen(false, { restoreFocus: false });
            window.scrollTo({ top: 0 });
            if (window.location.hash) {
                history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
            }
        });
    }

    const settingsModalTrigger = document.getElementById('settings-modal-trigger');
    if (settingsModalTrigger) {
        settingsModalTrigger.addEventListener('click', () => {
            setDrawerOpen(false, { restoreFocus: false });
        });
    }
});

onDomReady(() => {
    const nav = document.querySelector('nav');
    if (!nav) {
        return;
    }

    const syncNavScrolled = () => {
        nav.classList.toggle('nav-scrolled', window.scrollY > 50);
    };

    syncNavScrolled();
    window.addEventListener('scroll', syncNavScrolled, { passive: true });
});

// Copy ID functionality with tooltip and first-time alert
onDomReady(() => {
    const copyBtns = document.querySelectorAll<HTMLButtonElement>('.copy-id-btn');
    const firstCopyAlert = document.getElementById('copy-id-alert');
    const toastContainer = document.getElementById('toast-container');
    const tooltipTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
    const originalTips = new WeakMap<Element, string>();
    let hasShownAlert = false;
    let alertHideTimer: ReturnType<typeof setTimeout> | null = null;
    let alertCleanupTimer: ReturnType<typeof setTimeout> | null = null;

    copyBtns.forEach(btn => {
        const tooltipWrapper = btn.closest('.tooltip');
        if (tooltipWrapper && !originalTips.has(tooltipWrapper)) {
            originalTips.set(tooltipWrapper, tooltipWrapper.getAttribute('data-tip') || '');
        }
    });

    const showFirstCopyAlert = () => {
        if (hasShownAlert || !firstCopyAlert) return;
        hasShownAlert = true;

        if (alertHideTimer !== null) clearTimeout(alertHideTimer);
        if (alertCleanupTimer !== null) clearTimeout(alertCleanupTimer);

        if (toastContainer) {
            toastContainer.style.display = '';
        }

        // Ensure the browser paints the hidden state before transitioning in
        firstCopyAlert.classList.remove('translate-y-0', 'opacity-100');
        firstCopyAlert.classList.add('-translate-y-10', 'opacity-0');
        void firstCopyAlert.offsetWidth;

        firstCopyAlert.classList.remove('-translate-y-10', 'opacity-0');
        firstCopyAlert.classList.add('translate-y-0', 'opacity-100');

        // Hide automatically after 8 seconds
        alertHideTimer = setTimeout(() => {
            firstCopyAlert.classList.remove('translate-y-0', 'opacity-100');
            firstCopyAlert.classList.add('-translate-y-10', 'opacity-0');

            alertCleanupTimer = setTimeout(() => {
                if (toastContainer) {
                    toastContainer.style.display = 'none';
                }
            }, 500); // Wait for transition
        }, 8000);
    };

    const executeCopy = async (btn: HTMLButtonElement): Promise<boolean> => {
        const textToCopy = btn.getAttribute('data-copy-id');
        const tooltipWrapper = btn.closest('.tooltip');
        if (!textToCopy) return false;

        try {
            await navigator.clipboard.writeText(textToCopy);

            if (tooltipWrapper) {
                if (!originalTips.has(tooltipWrapper)) {
                    originalTips.set(tooltipWrapper, tooltipWrapper.getAttribute('data-tip') || '');
                }

                const existingTimer = tooltipTimers.get(tooltipWrapper);
                if (existingTimer) {
                    clearTimeout(existingTimer);
                }

                tooltipWrapper.setAttribute('data-tip', getLocalizedString('copy_id_copied', 'Copied!'));

                const resetTimer = setTimeout(() => {
                    const tipKey = tooltipWrapper.getAttribute('data-i18n-tip');
                    const fallbackTip = originalTips.get(tooltipWrapper) || '';
                    const restoredTip = tipKey ? getLocalizedString(tipKey, fallbackTip) : fallbackTip;
                    tooltipWrapper.setAttribute('data-tip', restoredTip);
                    tooltipTimers.delete(tooltipWrapper);
                }, 1500);
                tooltipTimers.set(tooltipWrapper, resetTimer);
            }

            return true;
        } catch (err) {
            console.error('Failed to copy text', err);
            return false;
        }
    };

    copyBtns.forEach(btn => {
        btn.addEventListener('click', async () => {
            const copied = await executeCopy(btn);
            if (copied) {
                showFirstCopyAlert();
            }
        });
    });
});

let developerMode = false;
// Check origin to determine developer mode - If yes, disable google analytics
function autoDeveloperMode(enableAutoDetect: boolean): boolean {
    if (!enableAutoDetect) {
        return false;
    }
    // Yes - Disable google analytics
    if (isDeveloperOrigin()) {
        developerMode = true;
        console.log("Developer mode automatically enabled for origin:", window.location.hostname);
        return true;
    }
    return false;
}
// Auto-detect developer mode on page load
autoDeveloperMode(AUTO_DETECT_DEV_MODE);
if (developerMode) {
    console.log("Developer mode is enabled. Google Analytics and certain features are disabled.");
}

function gtag(...args: unknown[]): void;
function gtag() {
    window.dataLayer?.push(arguments);
}

onDomReady(function() {
    if (!developerMode) {
        if (!document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) {
            const gaScript = document.createElement('script');
            gaScript.async = true;
            gaScript.src = 'https://www.googletagmanager.com/gtag/js?id=G-YCECGQET86';
            document.head.appendChild(gaScript);
        }
        window.dataLayer = window.dataLayer || [];
        gtag('js', new Date());
        gtag('config', 'G-YCECGQET86');
    }
});
