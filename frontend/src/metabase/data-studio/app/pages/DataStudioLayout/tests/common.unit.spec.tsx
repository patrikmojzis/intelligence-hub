import fetchMock from "fetch-mock";

import { screen, waitFor } from "__support__/ui";
import * as Urls from "metabase/urls";

import { setup } from "./setup";

describe("DataStudioLayout", () => {
  beforeEach(() => {
    fetchMock.removeRoutes();
    fetchMock.clearHistory();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("sidebar rendering", () => {
    it("should render the sidebar with navigation tabs", async () => {
      setup({ remoteSyncBranch: "main" });

      await waitFor(() => {
        expect(screen.getByTestId("data-studio-nav")).toBeInTheDocument();
      });

      expect(screen.getByText("Connected data")).toBeInTheDocument();
    });

    it("should render content area", async () => {
      setup({ remoteSyncBranch: null });

      await waitFor(() => {
        expect(screen.getByTestId("data-studio-nav")).toBeInTheDocument();
      });

      expect(screen.getByTestId("content")).toBeInTheDocument();
    });
  });

  it.each([false, true])(
    "hides transform navigation when transforms-enabled is %s",
    async (enabled) => {
      setup({ transformsSetupComplete: enabled, transformsEnabled: enabled });
      expect(await screen.findByTestId("data-studio-nav")).toBeInTheDocument();
      expect(
        screen.queryByLabelText("Data transformation"),
      ).not.toBeInTheDocument();
    },
  );

  describe("settings tab", () => {
    it("shows Settings for admins after transform setup is complete", async () => {
      setup({ isAdmin: true, transformsSetupComplete: true });

      const tab = await screen.findByLabelText("Settings");
      expect(tab).toHaveAttribute("href", Urls.dataStudioSettings());
    });

    it("hides Settings before transform setup is complete", async () => {
      setup({ isAdmin: true, transformsSetupComplete: false });

      expect(await screen.findByTestId("data-studio-nav")).toBeInTheDocument();
      expect(screen.queryByLabelText("Settings")).not.toBeInTheDocument();
    });

    it("hides Settings for non-admins even after transform setup is complete", async () => {
      setup({
        isAdmin: false,
        canAccessTransforms: true,
        transformsSetupComplete: true,
        transformsEnabled: true,
      });

      expect(await screen.findByTestId("data-studio-nav")).toBeInTheDocument();
      expect(screen.queryByLabelText("Settings")).not.toBeInTheDocument();
    });
  });
});
