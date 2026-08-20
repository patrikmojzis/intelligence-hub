import { useEffect, useState } from "react";

import {
  type PandaChatSession,
  fetchPandaChatSession,
} from "metabase/api/panda-chat-widget";
import {
  PANDA_CHAT_CONFIG_CHANGED,
  activatePandaChatWidget,
  destroyActivePandaChatWidget,
  refreshPandaChatWidget,
} from "metabase/common/components/PandaChatWidget/widget-manager";
import { useSelector } from "metabase/redux";
import { getUser } from "metabase/selectors/user";

const REFRESH_AFTER_MS = 4 * 60 * 1000;

export function PandaChatWidgetController() {
  const currentUser = useSelector(getUser);
  const currentUserId = currentUser?.id;
  const [configurationRevision, setConfigurationRevision] = useState(0);

  useEffect(() => {
    const handleConfigurationChange = () => {
      setConfigurationRevision((revision) => revision + 1);
    };
    window.addEventListener(
      PANDA_CHAT_CONFIG_CHANGED,
      handleConfigurationChange,
    );
    return () => {
      window.removeEventListener(
        PANDA_CHAT_CONFIG_CHANGED,
        handleConfigurationChange,
      );
    };
  }, []);

  useEffect(() => {
    if (currentUserId == null) {
      destroyActivePandaChatWidget();
      return;
    }

    const abortController = new AbortController();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let mountedWidget: Awaited<ReturnType<typeof activatePandaChatWidget>>;

    const scheduleRefresh = (session: PandaChatSession) => {
      refreshTimer = setTimeout(
        async () => {
          try {
            const refreshedSession = await fetchPandaChatSession(
              abortController.signal,
            );
            if (!refreshedSession || !mountedWidget) {
              if (mountedWidget) {
                destroyActivePandaChatWidget(mountedWidget);
              }
              return;
            }
            const refreshed = await refreshPandaChatWidget(
              mountedWidget,
              refreshedSession,
            );
            if (refreshed && !abortController.signal.aborted) {
              scheduleRefresh(refreshedSession);
            }
          } catch {
            if (mountedWidget) {
              destroyActivePandaChatWidget(mountedWidget);
            }
          }
        },
        Math.max(
          0,
          Math.min(REFRESH_AFTER_MS, session.expiresAt * 1000 - Date.now()),
        ),
      );
    };

    const start = async () => {
      try {
        const session = await fetchPandaChatSession(abortController.signal);
        if (!session || abortController.signal.aborted) {
          return;
        }
        mountedWidget = await activatePandaChatWidget(session);
        if (mountedWidget && !abortController.signal.aborted) {
          scheduleRefresh(session);
        }
      } catch {
        // Authentication failures are fail-closed: never leave an anonymous widget mounted.
        if (mountedWidget) {
          destroyActivePandaChatWidget(mountedWidget);
        }
      }
    };

    void start();

    return () => {
      abortController.abort();
      if (refreshTimer) {
        clearTimeout(refreshTimer);
      }
      destroyActivePandaChatWidget(mountedWidget ?? undefined);
    };
  }, [configurationRevision, currentUserId]);

  return null;
}
