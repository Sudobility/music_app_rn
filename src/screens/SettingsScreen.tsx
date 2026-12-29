/**
 * Settings, as master and detail — the account first, then what the account
 * holds, then what belongs to the device. The app's master/detail
 * (`components/layout/MasterDetail.tsx`): the list is a stack of its own, and
 * each section a screen of the detail stack beside it — or, on a phone in
 * portrait, of the one stack it is pushed onto.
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
import { createContext, useContext, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  AppVersion,
  Select,
  SplitMenuList,
  Text,
  useMasterDetail,
  type MasterDetailRoute,
  type MasterDetailScreen,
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
import {
  AppMasterDetail,
  detailScreen,
  masterScreen,
} from '@/components/layout/MasterDetail';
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
 * `useNavigation()`, because the list and the sections are screens of
 * navigation trees of their own and that hook would answer theirs; the list
 * reaches it through `SettingsHostContext`.
 */
export type SettingsScreenProps = {
  navigation: { navigate: (route: 'Docs' | 'Resources' | 'Community') => void };
  route: { params?: MainTabParamList['Settings'] };
};

/** Each section's detail screen. */
const SECTION_SCREEN = Object.fromEntries(
  SETTINGS_SECTIONS.map(section => [section, `Settings.${section}`]),
) as Record<SettingsSection, string>;

const sectionRoute = (section: SettingsSection): MasterDetailRoute => ({
  name: SECTION_SCREEN[section],
});

const sectionOf = (name: string | undefined): SettingsSection | undefined =>
  SETTINGS_SECTIONS.find(section => SECTION_SCREEN[section] === name);

/** Wide with nothing chosen: the account, which is always listed first. */
const ACCOUNT = sectionRoute('account');

/** What the list needs from the screen that holds it. */
type SettingsHost = {
  sections: SettingsSection[];
  navigation: SettingsScreenProps['navigation'];
};

const SettingsHostContext = createContext<SettingsHost | null>(null);

/** The list: the chosen section marked, or the account where it is shown. */
function SettingsMenuScreen() {
  const { t } = useTranslation();
  const host = useContext(SettingsHostContext)!;
  const { sections, navigation } = host;
  const { isWide, selected, showDetail, showMaster } = useMasterDetail();
  const chosen = sectionOf(selected?.name);
  // What is shown is what is listed: signing out while Credits is showing
  // takes Credits off the list, and the pane goes back to the account (wide)
  // or the list (narrow) rather than showing a section the list no longer
  // names.
  const gone = chosen !== undefined && !sections.includes(chosen);
  useEffect(() => {
    if (gone) showMaster();
  }, [gone, showMaster]);

  const entries = [
    ...sections.map(id => ({ id, label: t(SECTION_LABEL[id]) })),
    ...(hasTabBar()
      ? []
      : LINKS.map(link => ({ id: link.route, label: t(link.labelKey) }))),
  ];

  return (
    <SplitMenuList
      label={t('nav.settings')}
      entries={entries}
      selected={chosen && !gone ? chosen : isWide ? 'account' : null}
      onSelect={id => {
        const link = LINKS.find(candidate => candidate.route === id);
        if (link) navigateTo(navigation, link.route);
        else showDetail(sectionRoute(id as SettingsSection));
      }}
    />
  );
}

const WorkspacesSection = () => <EntitiesPage section="workspaces" />;
const MembersSection = () => <EntitiesPage section="members" />;
const InvitationsSection = () => <EntitiesPage section="invitations" />;
const PrivacySection = () => <LegalSection doc="privacy" />;
const TermsSection = () => <LegalSection doc="terms" />;

const SECTION_COMPONENT: Record<SettingsSection, ComponentType> = {
  account: AccountSection,
  credits: CreditsScreen,
  history: CreditHistorySection,
  workspaces: WorkspacesSection,
  members: MembersSection,
  invitations: InvitationsSection,
  apiKeys: EntityApiKeysPage,
  manageCoupons: ManageCouponsSection,
  reviewFlags: ReviewFlagsSection,
  appearance: AppearanceSection,
  claude: ClaudeSection,
  privacy: PrivacySection,
  terms: TermsSection,
};

export const SETTINGS_MASTER_SCREENS: MasterDetailScreen[] = [
  masterScreen('SettingsMenu', SettingsMenuScreen, 'nav.settings'),
];

/** A section is a pane, held to the reading width. */
export const SETTINGS_DETAIL_SCREENS: MasterDetailScreen[] =
  SETTINGS_SECTIONS.map(section =>
    detailScreen(
      SECTION_SCREEN[section],
      SECTION_COMPONENT[section],
      SECTION_LABEL[section],
      { capped: true },
    ),
  );

export function SettingsScreen({ navigation, route }: SettingsScreenProps) {
  useEffect(() => {
    trackScreenView('SettingsScreen');
  }, []);

  const { user } = useAuth();
  const siteAdmin = useSiteAdmin();
  const sections = settingsSectionsFor(user !== null, siteAdmin);

  // A section asked for from outside the screen — once it is listed for this
  // reader (a session restored after mount makes it so).
  const requested = route.params?.section;
  const requestedAt = route.params?.at;
  const offered =
    requested !== undefined && sections.includes(requested)
      ? requested
      : undefined;
  const [detailRoute, setDetailRoute] = useState<MasterDetailRoute | null>(
    offered ? sectionRoute(offered) : null,
  );
  useEffect(() => {
    if (offered !== undefined) setDetailRoute(sectionRoute(offered));
  }, [offered, requestedAt]);

  const host: SettingsHost = { sections, navigation };

  return (
    <SettingsHostContext.Provider value={host}>
      <View className="bg-background flex-1">
        {/* The way back; nothing at all where the navigator draws its own. */}
        <View className="px-4">
          <ScreenBackBar />
        </View>
        <AppMasterDetail
          masterScreens={SETTINGS_MASTER_SCREENS}
          detailScreens={SETTINGS_DETAIL_SCREENS}
          defaultDetail={ACCOUNT}
          detailRoute={detailRoute}
          onDetailRouteChange={setDetailRoute}
        />
      </View>
    </SettingsHostContext.Provider>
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
