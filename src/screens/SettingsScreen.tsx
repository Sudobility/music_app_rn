/**
 * Settings, as master and detail — the account first, then what the account
 * holds, then what belongs to the device. The split view is
 * `sudojo_app_rn`'s (`SplitViewContainer`): a list with its own navigation
 * bar, and the chosen section beside it under a bar of its own.
 *
 * **What is listed depends on who is signed in.** Signed out there is the
 * account — which is then the sign-in form — and Appearance. Signed in there
 * is everything the web dashboard offers, in its order: Credits (which holds
 * the coupon form), Credit history, API keys, and Manage coupons for a site
 * administrator. The account's sections are not listed for somebody with no
 * account: each would be a page saying only "sign in", under the one entry
 * that does exactly that.
 *
 * **Appearance comes before the legal pages**, as the one section about the
 * app rather than the person; the Privacy Policy and Terms of Service sit last
 * and are offered signed out too, since reading them needs no account.
 *
 * Docs, Resources and Community are tabs where there is a tab bar. Without
 * one this screen is still the way to them, so they are listed after the
 * sections and leave the screen rather than fill the pane.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  AppVersion,
  Select,
  MasterDetailLayout,
  SplitMenuList,
  Text,
} from '@sudobility/components-rn';
import { version as appVersion } from '../../package.json';
import { CONSTANTS } from '@/config/constants';
import { useTheme } from '@/config/ThemeContext';
import { devicePrefs } from '@/config/useDevicePrefs';
import { THEME_MODE_OPTIONS } from '@sudobility/music_types';
import type { ThemeMode } from '@sudobility/music_types';
import { SUPPORTED_LANGUAGES, languageFor } from '@/i18n';
import { hasTabBar } from '@/app/tab-bar';
import type { MainTabParamList } from '@/app/Navigation';
import { ScreenBackBar } from '@/components/layout/ScreenBackBar';
import { useNavigationTheme } from '@/app/useNavigationTheme';
import {
  DETAIL_MAX_WIDTH,
  EmbeddedScreen,
} from '@/components/layout/EmbeddedScreen';
import { usePrimaryPanelWidth } from '@/components/layout/SplitViewContainer';
import { useAuth } from '@/auth/AuthContext';
import { useSiteAdmin } from '@/auth/useSiteAdmin';
import { CreditsScreen } from './CreditsScreen';
import { ScreenScaffold } from './ScreenScaffold';
import { AccountSection } from './settings/AccountSection';
import { ClaudeSection } from './settings/ClaudeSection';
import { EntityApiKeysPage } from './settings/ApiKeysSection';
import { CreditHistorySection } from './settings/CreditHistorySection';
import { ManageCouponsSection } from './settings/ManageCouponsSection';
import { ReviewFlagsSection } from './settings/ReviewFlagsSection';
import { LegalSection } from './settings/LegalSection';
import { EntitiesPage } from './settings/EntitiesPage';
import { trackScreenView } from '@/analytics';

/** The sections, in the order they are listed. */
export const SETTINGS_SECTIONS = [
  'account',
  'credits',
  'history',
  'workspaces',
  'members',
  'invitations',
  'apiKeys',
  'manageCoupons',
  'reviewFlags',
  'appearance',
  'claude',
  'privacy',
  'terms',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** A record, so a section added to the list fails to compile without a name. */
const SECTION_LABEL: Record<SettingsSection, string> = {
  account: 'settings.account',
  credits: 'nav.credits',
  history: 'dashboard.creditHistory',
  workspaces: 'dashboard.workspaces',
  members: 'dashboard.members',
  invitations: 'dashboard.invitations',
  apiKeys: 'dashboard.apiKeys',
  manageCoupons: 'dashboard.manageCoupons',
  reviewFlags: 'dashboard.reviewFlags',
  appearance: 'settings.page.appearanceLabel',
  claude: 'settings.claudeLabel',
  privacy: 'settings.privacyPolicy',
  terms: 'settings.termsOfService',
};

/**
 * What is offered whoever is asking: the way in, the device's own, and the
 * legal documents — a privacy policy and terms need no account to read.
 */
const FOR_EVERYONE: readonly SettingsSection[] = [
  'account',
  'appearance',
  'claude',
  'privacy',
  'terms',
];
/** What only a site administrator is offered. */
const ADMIN_ONLY: readonly SettingsSection[] = ['manageCoupons', 'reviewFlags'];

/** The sections offered to this reader, in the listed order. */
export function settingsSectionsFor(
  signedIn: boolean,
  siteAdmin: boolean,
  showEntities = CONSTANTS.SHOW_ENTITIES,
): SettingsSection[] {
  return SETTINGS_SECTIONS.filter(section => {
    if (FOR_EVERYONE.includes(section)) return true;
    if (!signedIn) return false;
    if (
      section === 'workspaces' ||
      section === 'members' ||
      section === 'invitations'
    )
      return showEntities;
    return siteAdmin || !ADMIN_ONLY.includes(section);
  });
}

/** Where this screen leads when nothing else does — see the file comment. */
const LINKS = [
  { route: 'Docs', labelKey: 'nav.docs' },
  { route: 'Resources', labelKey: 'nav.resources' },
  { route: 'Community', labelKey: 'nav.community' },
] as const;

/**
 * What the screen is handed by whichever navigator holds it — a tab under a
 * tab bar, a stack screen without one. Taken as props rather than through
 * `useNavigation()`, because the panels below are navigation trees of their
 * own and that hook would answer theirs.
 */
export type SettingsScreenProps = {
  navigation: { navigate: (route: 'Docs' | 'Resources' | 'Community') => void };
  route: { params?: MainTabParamList['Settings'] };
};

export function SettingsScreen({ navigation, route }: SettingsScreenProps) {
  useEffect(() => {
    trackScreenView('SettingsScreen');
  }, []);

  const { t } = useTranslation();
  const navTheme = useNavigationTheme();
  const masterWidth = usePrimaryPanelWidth();
  const { user } = useAuth();
  const siteAdmin = useSiteAdmin();
  const sections = settingsSectionsFor(user !== null, siteAdmin);
  const [chosen, setChosen] = useState<SettingsSection>('account');
  // Whether the reader has drilled into a section, so a collapse after a
  // rotation reopens on it rather than on the list (owned here, since the split
  // view's drill-in is rebuilt on every breakpoint crossing).
  const [detailFocused, setDetailFocused] = useState(false);
  // What is shown is what is listed: signing out while Credits is showing
  // takes Credits off the list, and the pane goes back to the first entry
  // rather than showing a section the list no longer names.
  const section = sections.includes(chosen) ? chosen : sections[0]!;

  // A section asked for from outside the screen.
  const requested = route.params?.section;
  const requestedAt = route.params?.at;
  useEffect(() => {
    if (requested !== undefined) {
      setChosen(requested);
      setDetailFocused(true);
    }
  }, [requested, requestedAt]);

  const entries = [
    ...sections.map(id => ({ id, label: t(SECTION_LABEL[id]) })),
    ...(hasTabBar()
      ? []
      : LINKS.map(link => ({ id: link.route, label: t(link.labelKey) }))),
  ];

  const choose = (id: string) => {
    const link = LINKS.find(candidate => candidate.route === id);
    if (link) navigateTo(navigation, link.route);
    else setChosen(id as SettingsSection);
  };

  return (
    <View className="bg-background flex-1">
      {/* The way back; nothing at all where the navigator draws its own. */}
      <View className="px-4">
        <ScreenBackBar />
      </View>
      <MasterDetailLayout
        collapsible
        headerShown
        masterWidth={masterWidth}
        theme={navTheme}
        masterTitle={t('nav.settings')}
        detailTitle={t(SECTION_LABEL[section])}
        // Split wherever Projects does rather than at the library's wider 400pt
        // default — a Samsung foldable unfolded (~600–720pt) is wide enough for
        // the list beside a section, and collapsing it there to a drill-down
        // wastes the width. Matches `ProjectsSplitView`'s 280.
        detailMinWidth={280}
        detailMaxWidth={DETAIL_MAX_WIDTH}
        detailFocused={detailFocused}
        onDetailFocusedChange={setDetailFocused}
        master={
          <SplitMenuList
            label={t('nav.settings')}
            entries={entries}
            selected={section}
            onSelect={choose}
          />
        }
        detail={
          // A pane: the back bar stands down, and the split view clears the
          // pane's own side safe area (right beside the list, both when drilled
          // in), so the sections do not clear theirs again.
          <EmbeddedScreen>
            {section === 'account' ? <AccountSection /> : null}
            {section === 'credits' ? <CreditsScreen /> : null}
            {section === 'history' ? <CreditHistorySection /> : null}
            {section === 'workspaces' ||
            section === 'members' ||
            section === 'invitations' ? (
              <EntitiesPage section={section} />
            ) : null}
            {section === 'apiKeys' ? <EntityApiKeysPage /> : null}
            {section === 'manageCoupons' ? <ManageCouponsSection /> : null}
            {section === 'reviewFlags' ? <ReviewFlagsSection /> : null}
            {section === 'appearance' ? <AppearanceSection /> : null}
            {section === 'claude' ? <ClaudeSection /> : null}
            {section === 'privacy' ? <LegalSection doc="privacy" /> : null}
            {section === 'terms' ? <LegalSection doc="terms" /> : null}
          </EmbeddedScreen>
        }
      />
    </View>
  );
}

/*
  One call per destination, each naming its route as a literal:
  `screens-reachable.test.ts` finds a screen's way in by reading the source
  for `navigate('Docs'`, and a route held in a variable is one it cannot see.
*/
function navigateTo(
  navigation: SettingsScreenProps['navigation'],
  route: (typeof LINKS)[number]['route'],
): void {
  if (route === 'Docs') navigation.navigate('Docs');
  else if (route === 'Resources') navigation.navigate('Resources');
  else navigation.navigate('Community');
}

function AppearanceSection() {
  const { t, i18n } = useTranslation();
  const { mode, setMode } = useTheme();
  return (
    <ScreenScaffold>
      <Row label={t('settings.language')}>
        <Select
          // Resolve whatever i18next is on to one of this build's codes, so the
          // picker shows the language actually in force — `zh-hant` stays
          // `zh-hant` rather than collapsing to `zh`, and a regional tag maps to
          // its base. `languageFor` is the same resolver the composition root uses.
          value={languageFor(i18n.language, [])}
          // A select's visible label sits outside it, so without this a screen
          // reader announces only the value — "English", with no word for what
          // is English.
          accessibilityLabel={t('settings.language')}
          options={SUPPORTED_LANGUAGES.map(code => ({
            value: code,
            label: t(`settings.language_${code}`),
          }))}
          // A device pref, so the choice survives a relaunch; the composition
          // root keeps i18next on whatever the prefs store says.
          onValueChange={(value: string) =>
            devicePrefs.getState().setLanguage(value)
          }
        />
      </Row>

      {/*
        `system` is offered alongside the two overrides rather than being the
        absence of one: "follow the OS again" is a choice a reader makes, and it
        is remembered like any other.
      */}
      <Row label={t('settings.theme')}>
        <Select
          value={mode}
          accessibilityLabel={t('settings.theme')}
          options={THEME_MODE_OPTIONS.map(option => ({
            value: option.value,
            label: t(option.labelKey),
          }))}
          onValueChange={(value: string) => setMode(value as ThemeMode)}
        />
      </Row>

      {/* The build, which a bug report needs and nothing else states. Read
          from `package.json`, which `push_all` bumps and syncs to the native
          platform files — so there is one version, not a second one typed.
          Here since the About screen went: it was the only place it showed. */}
      <View className="pt-2">
        <AppVersion appName={CONSTANTS.APP_NAME} version={appVersion} />
      </View>
    </ScreenScaffold>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View className="border-border flex-row items-center justify-between border-b py-3">
      <Text className="text-foreground">{label}</Text>
      {children}
    </View>
  );
}
