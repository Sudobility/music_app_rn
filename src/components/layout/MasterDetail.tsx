/**
 * The app's master/detail: `@sudobility/components-rn`'s `MasterDetailLayout`
 * in its navigator form, with this app's widths, theme and pane rules applied
 * once. Projects, Docs and Settings are each built from it.
 *
 * - **Wide** (a tablet, a landscape phone, every desktop window): the master
 *   and the detail are two independent navigation stacks side by side, as a
 *   split view controller has them. A master row chooses a detail screen
 *   (`useMasterDetail().showDetail(route)`), which resets the detail stack to
 *   it.
 * - **Narrow** (a phone in portrait): one stack of both sets, nested in the
 *   tab that holds it; choosing pushes the detail over the list and Back
 *   returns to it. The choice is kept across a rotation.
 *
 * What this adds to the library's layout:
 *
 * - **A default detail.** Wide with nothing chosen, the detail shows
 *   `defaultDetail` (the first topic, the account, New) rather than an empty
 *   pane — the web's model. It is not a *choice*: a collapse to one column
 *   reopens on the list, not on a pane the reader never asked for.
 * - **The panel width** (`usePrimaryPanelWidth`), by device rather than by the
 *   window (this app never sizes from `useWindowDimensions()`; on macOS it
 *   reports the display).
 * - **The pane rules** (`detailScreen`): every detail screen is an
 *   `EmbeddedScreen` (a body-drawn back control stands down, the detail
 *   padding applies), painted the background, clear of the side safe area the
 *   layout hands it (right beside the list, both when drilled in), and
 *   optionally capped to `DETAIL_MAX_WIDTH`.
 * - **The bars.** Every stack screen wears the platform's own titled bar,
 *   centred; on a desktop the master's is left off, since the window already
 *   titles the app and a title-only bar over the sidebar is chrome.
 *
 * Screen arrays are module-level constants: a new array rebuilds the stacks.
 * Titles are `options` functions reading i18next, re-read when the language
 * changes. A screen needs what its host owns (an `onProjectOpened`, a host
 * `navigate`) through a React context the host provides — context crosses the
 * layout's navigation trees, `useNavigation()` does not.
 */
import { useMemo } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Platform, View } from 'react-native';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  NavigationContainer,
  NavigationIndependentTree,
} from '@react-navigation/native';
import type { ParamListBase, Theme } from '@react-navigation/native';
import {
  MasterDetailLayout,
  useFormFactor,
  useSurfaceInsets,
  type MasterDetailRoute,
  type MasterDetailScreen,
} from '@sudobility/components-rn';
import { createAppStackNavigator } from '@/app/createAppStackNavigator';
import { useNavigationTheme } from '@/app/useNavigationTheme';
import { DETAIL_MAX_WIDTH, EmbeddedScreen } from './EmbeddedScreen';

const DESKTOP = Platform.OS === 'macos' || Platform.OS === 'windows';

/** The primary panel's width, in points — `sudojo_app_rn`'s. */
export const PRIMARY_PANEL_WIDTH = 320;

/**
 * The same, on a phone. A phone in landscape is some 750 points across once
 * its cutout is cleared, and a 320-point list took over two fifths of that
 * to show names a line long; this leaves the detail the rest.
 */
export const PHONE_PRIMARY_PANEL_WIDTH = 240;

/**
 * The narrowest a detail is drawn beside the list, in points: two columns
 * wherever the list and this fit, one below. Lower than the library's 400 so
 * an iPad, a Samsung foldable unfolded (~600–720pt) and the iPhone Duo split,
 * and only a narrow phone or a folded cover screen drills in.
 */
export const DETAIL_MIN_WIDTH = 280;

/**
 * How wide the list is here. By the device, not the window: a phone is a
 * phone however it is held, and this app never sizes from the window.
 */
export function usePrimaryPanelWidth(): number {
  return useFormFactor() === 'phone'
    ? PHONE_PRIMARY_PANEL_WIDTH
    : PRIMARY_PANEL_WIDTH;
}

/** A route's identity, by name and params. */
export function routeKey(route: MasterDetailRoute | null | undefined): string {
  return route ? JSON.stringify([route.name, route.params ?? null]) : '';
}

type ScreenTitle = string | ((params: object | undefined) => string);

const titleOf = (title: ScreenTitle, params: object | undefined): string =>
  typeof title === 'function' ? title(params) : i18next.t(title);

/**
 * A master screen: the list. `title` is an i18n key, or a function of the
 * route's params that returns the title itself.
 */
export function masterScreen(
  name: string,
  component: ComponentType<any>,
  title: ScreenTitle,
): MasterDetailScreen {
  return {
    name,
    component,
    options: ({ route }) => ({
      title: titleOf(title, route.params),
      ...(DESKTOP ? { headerShown: false } : null),
    }),
  };
}

/**
 * A detail screen, dressed as a pane (see the file comment). `capped` holds
 * its content to `DETAIL_MAX_WIDTH`, centred, as a reading column is.
 */
export function detailScreen(
  name: string,
  Content: ComponentType<any>,
  title: ScreenTitle,
  { capped = false }: { capped?: boolean } = {},
): MasterDetailScreen {
  const Pane = (props: object) => (
    <DetailPane capped={capped}>
      <Content {...props} />
    </DetailPane>
  );
  Pane.displayName = `DetailPane(${name})`;
  return {
    name,
    component: Pane,
    options: ({ route }) => ({ title: titleOf(title, route.params) }),
  };
}

/**
 * A pane's frame. The layout hands each column the window insets with the
 * edge it shares with the divider zeroed, so padding by them clears the notch
 * on the outer side only — and, drilled in full-width, on both.
 */
function DetailPane({
  capped,
  children,
}: {
  capped: boolean;
  children: ReactNode;
}) {
  const insets = useSurfaceInsets();
  return (
    <View
      className="bg-background min-h-0 flex-1"
      style={{ paddingLeft: insets.left, paddingRight: insets.right }}
    >
      <EmbeddedScreen>
        {capped ? (
          <View className="flex-1 items-center">
            <View
              className="w-full flex-1"
              style={{ maxWidth: DETAIL_MAX_WIDTH }}
            >
              {children}
            </View>
          </View>
        ) : (
          children
        )}
      </EmbeddedScreen>
    </View>
  );
}

export type AppMasterDetailProps = {
  /** The master stack's screens (`masterScreen`); the first is its root. */
  masterScreens: MasterDetailScreen[];
  /** The detail stack's screens (`detailScreen`). */
  detailScreens: MasterDetailScreen[];
  /**
   * Wide with nothing chosen, the detail shown — not a choice (see the file
   * comment). Omitted, the detail is empty until something is chosen.
   */
  defaultDetail?: MasterDetailRoute;
  /** The chosen detail from outside (a deep link, a request). */
  detailRoute?: MasterDetailRoute | null;
  /** The chosen detail changed: chosen, cleared, or Back when narrow. */
  onDetailRouteChange?: (route: MasterDetailRoute | null) => void;
  /**
   * Drill in where there is room for only one column (default true). Off for
   * a surface that is only ever shown wide (the desktop Projects window).
   */
  collapsible?: boolean;
};

export function AppMasterDetail({
  masterScreens,
  detailScreens,
  defaultDetail,
  detailRoute,
  onDetailRouteChange,
  collapsible = true,
}: AppMasterDetailProps) {
  const theme = useNavigationTheme();
  const masterWidth = usePrimaryPanelWidth();
  // Screen titles are `options` functions reading i18next: a new
  // `screenOptions` on a language change re-evaluates them.
  const { i18n } = useTranslation();
  const screenOptions = useMemo(() => ({ headerShown: true }), [i18n.language]);
  const emptyDetail = defaultDetail ? (
    <DefaultDetail
      key={`${routeKey(defaultDetail)}:${i18n.language}`}
      screens={detailScreens}
      route={defaultDetail}
      theme={theme}
    />
  ) : undefined;

  return (
    // The bar's colour behind everything, full-bleed: the strip a native bar
    // leaves above its opaque background reads as part of the bar, not as the
    // app background in a band.
    <View className="flex-1" style={{ backgroundColor: theme.colors.card }}>
      <MasterDetailLayout
        masterScreens={masterScreens}
        detailScreens={detailScreens}
        emptyDetail={emptyDetail}
        detailRoute={detailRoute}
        onDetailRouteChange={onDetailRouteChange}
        screenOptions={screenOptions}
        masterWidth={masterWidth}
        detailMinWidth={DETAIL_MIN_WIDTH}
        collapsible={collapsible}
        headerTitleAlign="center"
        theme={theme}
      />
    </View>
  );
}

const DefaultStack = createAppStackNavigator<ParamListBase>();

/**
 * The default detail, drawn as the detail stack draws a choice — the same
 * screens under the same bar — so choosing it changes nothing on screen.
 */
function DefaultDetail({
  screens,
  route,
  theme,
}: {
  screens: MasterDetailScreen[];
  route: MasterDetailRoute;
  theme: Theme;
}) {
  return (
    <NavigationIndependentTree>
      <NavigationContainer
        theme={theme}
        initialState={{
          index: 0,
          routes: [{ name: route.name, params: route.params }],
        }}
      >
        <DefaultStack.Navigator
          screenOptions={{ headerShown: true, headerTitleAlign: 'center' }}
        >
          {screens.map(screen => (
            <DefaultStack.Screen
              key={screen.name}
              name={screen.name}
              component={screen.component}
              options={screen.options as never}
              initialParams={screen.initialParams}
            />
          ))}
        </DefaultStack.Navigator>
      </NavigationContainer>
    </NavigationIndependentTree>
  );
}
