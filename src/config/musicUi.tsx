/**
 * The one place this app plugs into `@sudobility/music_ui` (the editor UI:
 * toolbar, transport, inspector, sheets, score view): the app's i18n handed
 * to the library as its texts, and its heroicons as the library's icons.
 * Mounted once in `App.tsx`, after `initializeI18n`.
 *
 * Texts: the library addresses its texts by this app's i18n keys (the music
 * libraries name their labels by key), so the mapping is the whole bundle,
 * regrouped — see `useMusicUiTexts` below. Navigation is by route name
 * through `NavigatorProvider` (`@/app/navigator`), so no path `navigate` is
 * passed; this app has no toast service, so neither is `notify`.
 */
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import i18next from 'i18next';
import './musicUiServices';
import {
  MusicUiProvider,
  type IconComponent,
  type MusicIconName,
  type MusicTextsOverride,
} from '@sudobility/music_ui';
import {
  ArrowDownTrayIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  BookOpenIcon,
  CameraIcon,
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  Cog6ToothIcon,
  DocumentArrowDownIcon,
  EllipsisHorizontalIcon,
  MusicalNoteIcon,
  PrinterIcon,
  QuestionMarkCircleIcon,
  RectangleStackIcon,
  XMarkIcon,
} from 'react-native-heroicons/outline';
import {
  ArrowPathRoundedSquareIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  CubeTransparentIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SpeakerWaveIcon,
} from 'react-native-heroicons/solid';
import { CONSTANTS } from '@/config/constants';

/**
 * The library's icons, by the name its shared components ask for
 * (`MusicIconName`): the heroicons this app has always drawn, in the style
 * (solid for the transport and the bar's own tools, outline for the title
 * bar) each had. The library hands each a `size` and a resolved `color`.
 * Every name is listed, so nothing falls back to the library's text glyphs.
 */
const MUSIC_UI_ICONS: Record<MusicIconName, IconComponent> = {
  check: CheckIcon,
  close: XMarkIcon,
  chevronLeft: ChevronLeftIcon,
  chevronDoubleLeft: ChevronDoubleLeftIcon,
  chevronDoubleRight: ChevronDoubleRightIcon,
  plus: PlusIcon,
  pencil: PencilIcon,
  more: EllipsisHorizontalIcon,
  zoomIn: MagnifyingGlassPlusIcon,
  zoomOut: MagnifyingGlassMinusIcon,
  play: PlayIcon,
  pause: PauseIcon,
  loop: ArrowPathRoundedSquareIcon,
  spatial: CubeTransparentIcon,
  speaker: SpeakerWaveIcon,
  warning: ExclamationTriangleIcon,
  undo: ArrowUturnLeftIcon,
  redo: ArrowUturnRightIcon,
  download: ArrowDownTrayIcon,
  exportFile: DocumentArrowDownIcon,
  print: PrinterIcon,
  camera: CameraIcon,
  history: ClockIcon,
  settings: Cog6ToothIcon,
  help: QuestionMarkCircleIcon,
  docs: BookOpenIcon,
  projects: RectangleStackIcon,
  music: MusicalNoteIcon,
};

const NAMESPACE = 'translation';
const FALLBACK_LANGUAGE = 'en';

type Bundle = { [key: string]: string | Bundle };

/** One group's texts by the rest of their key (`tab.note`), `{{x}}` as `{x}`. */
function flatten(node: Bundle, prefix: string, into: Record<string, string>) {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      into[prefix + key] = value
        // i18next's `defaultVariables`: the app's name is not a translation.
        .replace(/\{\{\s*appName\s*\}\}/g, CONSTANTS.APP_NAME)
        .replace(/\{\{\s*(\w+)\s*\}\}/g, '{$1}');
    } else if (value && typeof value === 'object') {
      flatten(value, `${prefix}${key}.`, into);
    }
  }
}

/** The bundle of each language, fallback first, as the library's groups. */
function bundleTexts(languages: readonly string[]): MusicTextsOverride {
  const texts: Record<string, Record<string, string>> = {};
  for (const language of languages) {
    if (!i18next.isInitialized) continue;
    const bundle = i18next.getResourceBundle(language, NAMESPACE) as
      Bundle | undefined;
    if (!bundle) continue;
    for (const [group, value] of Object.entries(bundle)) {
      if (!value || typeof value !== 'object') continue;
      flatten(value, '', (texts[group] ??= {}));
    }
  }
  return texts;
}

/** Bumped whenever the language changes or a bundle changes. */
let version = 0;
function subscribe(onChange: () => void): () => void {
  const bump = () => {
    version += 1;
    onChange();
  };
  i18next.on('languageChanged', bump);
  i18next.on('initialized', bump);
  i18next.store?.on('added', bump);
  i18next.store?.on('removed', bump);
  return () => {
    i18next.off('languageChanged', bump);
    i18next.off('initialized', bump);
    i18next.store?.off('added', bump);
    i18next.store?.off('removed', bump);
  };
}
const getVersion = () => version;

/**
 * The library's texts in the current language: every key this app has, over
 * the English fallback, exactly what `t()` would have answered. Keys the
 * bundle lacks stay on the library's English defaults.
 */
function useMusicUiTexts(): { texts: MusicTextsOverride; language: string } {
  const loaded = useSyncExternalStore(subscribe, getVersion, getVersion);
  const language = i18next.language ?? FALLBACK_LANGUAGE;
  const texts = useMemo(
    () =>
      bundleTexts(
        language === FALLBACK_LANGUAGE
          ? [FALLBACK_LANGUAGE]
          : [FALLBACK_LANGUAGE, language],
      ),
    // `loaded` re-maps the texts when a bundle changes.
    [language, loaded],
  );
  return { texts, language };
}

/** The plural category i18next itself picks (`one`, `few`, `other`, …). */
function pluralCategoryFor(language: string): (count: number) => string {
  return count => {
    const suffix = i18next.services?.pluralResolver?.getSuffix(language, count);
    const category = typeof suffix === 'string' ? suffix.replace(/^_/, '') : '';
    return category || (count === 1 ? 'one' : 'other');
  };
}

export function MusicUiHost({ children }: { children: ReactNode }) {
  const { texts, language } = useMusicUiTexts();
  const pluralCategory = useMemo(() => pluralCategoryFor(language), [language]);
  return (
    <MusicUiProvider
      texts={texts}
      language={language}
      pluralCategory={pluralCategory}
      icons={MUSIC_UI_ICONS}
    >
      {children}
    </MusicUiProvider>
  );
}
