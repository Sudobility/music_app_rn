/**
 * Using the product from Claude — the web Settings page's "AI assistants"
 * section.
 *
 * The body is `@sudobility/mcp_pages`'s: it reads `GET <API>/mcp/info` and
 * offers the link to the Claude plugin music_api serves (its skills plus a
 * connection to the API's own MCP server). A plugin is installed on a
 * computer, so the main action shares the link rather than downloading here.
 * It needs no account — the download holds no credential — which is why the
 * section is listed signed out too. Approving an assistant's connection is
 * the web app's page (`/oauth/authorize`), not this app's.
 *
 * The page does not scroll, so this section's ScrollView does
 * `ScreenScaffold`'s job for it: the pane's padding, the side cutouts a full-width pane has to clear, and
 * the bottom inset — under the tabs that is the tab bar, which the last row
 * would otherwise sit behind. Its colours come from the app theme through
 * NativeWind.
 */
import { ScrollView } from 'react-native';
import { McpConnectPage } from '@sudobility/mcp_pages';
import { CONSTANTS } from '@/config/constants';
import { useSafeAreaInsets } from '@/platform/SafeArea';
import { useSafeEdges } from '@/platform/safe-edges';
import {
  useContentPadding,
  useSidesHandled,
} from '@/components/layout/EmbeddedScreen';
import { trackButtonClick } from '@/analytics';
import { ServerUnavailable, ScreenScaffold } from '../ScreenScaffold';

/** The padding as a screen of its own, in points — `ScreenScaffold`'s. */
const SCREEN_PADDING = 16;

export function ClaudeSection() {
  const insets = useSafeAreaInsets();
  const edges = useSafeEdges();
  const sidesHandled = useSidesHandled();
  const padding = useContentPadding(SCREEN_PADDING);

  // A local-only build has no server to ask, and says so the way every other
  // section does rather than showing a failed request.
  if (!CONSTANTS.API_URL) {
    return (
      <ScreenScaffold>
        <ServerUnavailable />
      </ScreenScaffold>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingTop: padding,
        paddingBottom: padding + (edges.bottom ? insets.bottom : 0),
        paddingLeft: padding + (!sidesHandled && edges.left ? insets.left : 0),
        paddingRight:
          padding + (!sidesHandled && edges.right ? insets.right : 0),
      }}
    >
      <McpConnectPage
        apiUrl={CONSTANTS.API_URL}
        productName={CONSTANTS.APP_NAME}
        onAction={action => trackButtonClick(`mcp_${action}`)}
      />
    </ScrollView>
  );
}
