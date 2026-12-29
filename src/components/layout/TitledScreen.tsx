/**
 * `TitledScreen` — a screen that is not a master/detail but wears the same
 * titled navigation bar its panes do (Community, Resources), so every screen
 * under the tab bar is headed the same way.
 */
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import {
  NavigationContainer,
  NavigationIndependentTree,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { hasTopTabBar } from '@/app/tab-bar';
import { useNavigationTheme } from '@/app/useNavigationTheme';

/**
 * Whether a screen draws a navigation bar of its own: where the system's tab
 * bar is along the bottom. Where it is along the top it would be a second row
 * on top of the tabs' own bar — but that never happens here (`hasTopTabBar` is
 * always false; the iPad tab bar is pinned to the bottom). A desktop draws
 * none.
 */
function hasPanelBar(): boolean {
  return (
    (Platform.OS === 'ios' || Platform.OS === 'android') && !hasTopTabBar()
  );
}

type PanelParamList = { Panel: undefined };
/*
  The platform's own navigation stack, so the bar is the system's — its height,
  the status-bar space above it and the centred title are the OS's, not computed
  here. One screen that never pushes; the bar is drawn for its title alone.
*/
const PanelStack = createNativeStackNavigator<PanelParamList>();

/**
 * A bar with `title` in it, over `children`: the platform's own header, on a
 * one-screen navigator of its own.
 */
function PanelBar({ title, children }: { title: string; children: ReactNode }) {
  const theme = useNavigationTheme();
  return (
    <NavigationIndependentTree>
      <NavigationContainer theme={theme}>
        <PanelStack.Navigator
          screenOptions={{
            headerShown: true,
            // The platform's own bar: its height and the status-bar space above
            // it are the system's, and the title sits centred as iOS's own
            // navigation bar has it.
            headerTitleAlign: 'center',
          }}
        >
          <PanelStack.Screen name="Panel" options={{ title }}>
            {() => children}
          </PanelStack.Screen>
        </PanelStack.Navigator>
      </NavigationContainer>
    </NavigationIndependentTree>
  );
}

/**
 * A screen that is not a master/detail, under a bar that names it: Community,
 * Resources. The same bar the master/detail's panes have, so every screen under
 * the tab bar is titled the same way. A desktop draws no bars, and the screen
 * is what it holds.
 */
export function TitledScreen({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  if (!hasPanelBar()) return <>{children}</>;
  return (
    // The bar's own red behind it, full-bleed: the native bar reserves the
    // status-bar space itself, and the strip it leaves above its opaque
    // background shows this red rather than the app background as a band. So
    // nothing clears the top here — the platform does.
    <View className="bg-primary flex-1">
      <PanelBar title={title}>{children}</PanelBar>
    </View>
  );
}
