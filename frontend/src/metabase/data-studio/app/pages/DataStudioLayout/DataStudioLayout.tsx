import { t } from "ttag";

import DataStudioLogo from "assets/img/data-studio-logo.svg";
import { useHasTokenFeature } from "metabase/common/hooks";
import {
  canAccessDataModel as canAccessDataModelSelector,
  useUserKeyValue,
} from "metabase/current-user";
import { useDataStudioSettings } from "metabase/data-studio/settings/hooks";
import {
  AreaLayout,
  AreaTab,
  AreaTabGroup,
} from "metabase/nav/components/AreaLayout";
import { PLUGIN_REMOTE_SYNC } from "metabase/plugins";
import { useSelector } from "metabase/redux";
import { Outlet, useLocation } from "metabase/router";
import * as Urls from "metabase/urls";

import { getCurrentTab } from "./utils";

export function DataStudioLayout() {
  const {
    value: _isNavbarOpened,
    setValue: setIsNavbarOpened,
    isLoading: isLoadingNavbarKey,
  } = useUserKeyValue({
    namespace: "data_studio",
    key: "isNavbarOpened",
  });
  const isNavbarOpened = _isNavbarOpened !== false;

  const { pathname } = useLocation();
  const canAccessDataModel = useSelector(canAccessDataModelSelector);
  const hasDirtyChanges = PLUGIN_REMOTE_SYNC.useHasLibraryDirtyChanges();
  const hasGlossaryDirtyChanges =
    PLUGIN_REMOTE_SYNC.useHasGlossaryDirtyChanges();

  const hasLibraryFeature = useHasTokenFeature("library");
  const hasDependenciesFeature = useHasTokenFeature("dependencies");
  const hasSchemaViewerFeature = useHasTokenFeature("schema-viewer");

  const settings = useDataStudioSettings();
  const currentTab = getCurrentTab(pathname);

  const upperNav = (
    <>
      <AreaTab
        label={t`Guide`}
        icon="book_open"
        to={Urls.dataStudioGuide()}
        isSelected={currentTab === "guide"}
        showLabel={isNavbarOpened}
      />

      <AreaTabGroup label={t`Data`} showLabel={isNavbarOpened}>
        {canAccessDataModel && (
          <AreaTab
            label={t`Connected data`}
            icon="database"
            to={Urls.dataStudioData()}
            isSelected={currentTab === "data"}
            showLabel={isNavbarOpened}
          />
        )}
      </AreaTabGroup>

      <AreaTabGroup label={t`Library`} showLabel={isNavbarOpened}>
        <AreaTab
          label={t`Semantic layer`}
          icon="repository"
          to={Urls.dataStudioLibrary()}
          isSelected={currentTab === "library"}
          showLabel={isNavbarOpened}
          isGated={!hasLibraryFeature}
          rightSection={
            hasDirtyChanges && PLUGIN_REMOTE_SYNC.CollectionSyncStatusBadge ? (
              <PLUGIN_REMOTE_SYNC.CollectionSyncStatusBadge />
            ) : null
          }
        />
        <AreaTab
          label={t`Glossary`}
          icon="glossary"
          to={Urls.dataStudioGlossary()}
          isSelected={currentTab === "glossary"}
          showLabel={isNavbarOpened}
          rightSection={
            hasGlossaryDirtyChanges &&
            PLUGIN_REMOTE_SYNC.CollectionSyncStatusBadge ? (
              <PLUGIN_REMOTE_SYNC.CollectionSyncStatusBadge />
            ) : null
          }
        />
      </AreaTabGroup>

      {(hasSchemaViewerFeature || hasDependenciesFeature) && (
        <AreaTabGroup label={t`Tools`} showLabel={isNavbarOpened}>
          {hasSchemaViewerFeature && (
            <AreaTab
              label={t`Schema viewer`}
              icon="network"
              to={Urls.dataStudioSchemaViewer()}
              isSelected={currentTab === "schema-viewer"}
              showLabel={isNavbarOpened}
            />
          )}
          {hasDependenciesFeature && (
            <AreaTab
              label={t`Dependency graph`}
              icon="dependencies"
              to={Urls.dependencyGraph()}
              isSelected={currentTab === "dependencies"}
              showLabel={isNavbarOpened}
            />
          )}
        </AreaTabGroup>
      )}
    </>
  );

  const lowerNav = (
    <>
      {settings.length > 0 && (
        <AreaTab
          label={t`Settings`}
          icon="gear"
          to={Urls.dataStudioSettings()}
          isSelected={currentTab === "settings"}
          showLabel={isNavbarOpened}
        />
      )}
    </>
  );

  return (
    <AreaLayout
      logo={
        <img
          alt={t`Data Studio Logo`}
          src={DataStudioLogo}
          width={32}
          height={32}
          style={{ display: "block" }}
        />
      }
      testId="data-studio-nav"
      isLoading={isLoadingNavbarKey}
      isNavbarOpened={isNavbarOpened}
      onNavbarToggle={setIsNavbarOpened}
      headerControls={<PLUGIN_REMOTE_SYNC.GitSyncAppBarControls />}
      upperNav={upperNav}
      lowerNav={lowerNav}
    >
      <Outlet />
    </AreaLayout>
  );
}
