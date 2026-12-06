import { lazyLoaders } from "__support__/lazy-routes";

import { getPythonTransformsRoutes } from "./routes";

describe("python transform routes", () => {
  it("resolves every page", async () => {
    const loaders = lazyLoaders(getPythonTransformsRoutes());

    expect(loaders).toHaveLength(2);

    for (const load of loaders) {
      expect((await load()).Component).toBeDefined();
    }
  });
});
