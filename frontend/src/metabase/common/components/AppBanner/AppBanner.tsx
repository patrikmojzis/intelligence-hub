import { getUserIsAdmin } from "metabase/current-user";
import { PLUGIN_SECURITY_CENTER } from "metabase/plugins";
import { useSelector } from "metabase/redux";
import { useSetting } from "metabase/settings";

import { ReadOnlyBanner } from "./ReadOnlyBanner";
import { UpgradeBanner, useUpgradeBanner } from "./UpgradeBanner";

export const AppBanner = () => {
  const isAdmin = useSelector(getUserIsAdmin);
  const migrateReadOnly = useSetting("read-only-mode");
  const upgradeBannerProps = useUpgradeBanner();

  if (migrateReadOnly) {
    return <ReadOnlyBanner />;
  }

  if (upgradeBannerProps) {
    return <UpgradeBanner {...upgradeBannerProps} />;
  }

  if (isAdmin && PLUGIN_SECURITY_CENTER.isEnabled) {
    const { SecurityCenterBanner } = PLUGIN_SECURITY_CENTER;
    return <SecurityCenterBanner />;
  }

  return null;
};
