/**
 * Using the product from Claude — the web Settings page's "AI assistants"
 * section.
 *
 * The body is `@sudobility/mcp_pages_rn`'s: it reads `GET <API>/mcp/info` and
 * offers the link to the Claude plugin music_api serves (its skills plus a
 * connection to the API's own MCP server). A plugin is installed on a
 * computer, so the main action shares the link rather than downloading here.
 * It needs no account — the download holds no credential — which is why the
 * section is listed signed out too. Approving an assistant's connection is
 * the web app's page (`/oauth/authorize`), not this app's.
 *
 * The component owns its scroll view, so this does `ScreenScaffold`'s job for
 * it: the scheme's colours from the design theme, the pane's padding, the
 * side cutouts a full-width pane has to clear, and the bottom inset — under
 * the tabs that is the tab bar, which the last row would otherwise sit
 * behind.
 */
import { useMemo } from 'react';
import { swissTheme } from '@sudobility/design/themes';
import { McpConnectPage } from '@sudobility/mcp_pages_rn';
import { hslTripleToHex } from '@sudobility/music_ui_rn';
import { CONSTANTS } from '@/config/constants';
import { useTheme } from '@/config/ThemeContext';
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
  const { resolved } = useTheme();
  const insets = useSafeAreaInsets();
  const edges = useSafeEdges();
  const sidesHandled = useSidesHandled();
  const padding = useContentPadding(SCREEN_PADDING);

  const colors = useMemo(() => {
    const tokens = resolved === 'dark' ? swissTheme.dark : swissTheme.light;
    return {
      background: hslTripleToHex(tokens.background),
      text: hslTripleToHex(tokens.foreground),
      muted: hslTripleToHex(tokens.mutedForeground),
      border: hslTripleToHex(tokens.border),
      surface: hslTripleToHex(tokens.card),
      primary: hslTripleToHex(tokens.primary),
      onPrimary: hslTripleToHex(tokens.primaryForeground),
      danger: hslTripleToHex(tokens.destructive),
    };
  }, [resolved]);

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
    <McpConnectPage
      apiUrl={CONSTANTS.API_URL}
      productName={CONSTANTS.APP_NAME}
      colors={colors}
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingTop: padding,
        paddingBottom: padding + (edges.bottom ? insets.bottom : 0),
        paddingLeft: padding + (!sidesHandled && edges.left ? insets.left : 0),
        paddingRight:
          padding + (!sidesHandled && edges.right ? insets.right : 0),
      }}
      onAction={action => trackButtonClick(`mcp_${action}`)}
    />
  );
}
