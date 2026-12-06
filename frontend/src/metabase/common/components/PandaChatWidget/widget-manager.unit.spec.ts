import type { PandaChatSession } from "metabase/api/panda-chat-widget";

import {
  type PandaChatWidget,
  activatePandaChatWidget,
  destroyActivePandaChatWidget,
  refreshPandaChatWidget,
  testPandaChatConnection,
} from "./widget-manager";

jest.mock("metabase/utils/csp", () => ({
  getCspNonce: jest.fn(() => "test-csp-nonce"),
}));

const SESSION: PandaChatSession = {
  enabled: true,
  baseUrl: "https://chat.salespanda.app",
  publicKey: "widget_test",
  issuer: "urn:metabase:site-id",
  identityToken: "signed.jwt.token",
  expiresAt: 1234,
};

function createWidget(
  auth: "authenticated" | "error" = "authenticated",
): jest.Mocked<PandaChatWidget> {
  return {
    init: jest
      .fn()
      .mockResolvedValue({ lifecycle: "ready", auth: "anonymous" }),
    signIn: jest.fn().mockResolvedValue({ lifecycle: "ready", auth }),
    destroy: jest.fn(),
  };
}

describe("Panda Chat widget manager", () => {
  let defaultWidget: jest.Mocked<PandaChatWidget>;
  let createdWidgets: Array<jest.Mocked<PandaChatWidget>>;

  beforeEach(() => {
    defaultWidget = createWidget();
    createdWidgets = [];
    window.PandaChatWidget = Object.assign(defaultWidget, {
      create: jest.fn(() => {
        const widget = createWidget();
        createdWidgets.push(widget);
        return widget;
      }),
    });
  });

  afterEach(() => {
    destroyActivePandaChatWidget();
    delete window.PandaChatWidget;
    jest.restoreAllMocks();
  });

  it("mounts only an authenticated launcher and destroys it on cleanup", async () => {
    const widget = await activatePandaChatWidget(SESSION);

    expect(widget).toBe(createdWidgets[0]);
    expect(widget?.init).toHaveBeenCalledWith({
      publicKey: SESSION.publicKey,
      baseUrl: SESSION.baseUrl,
      launcher: true,
      styleNonce: "test-csp-nonce",
    });
    expect(widget?.signIn).toHaveBeenCalledWith({
      token: SESSION.identityToken,
    });

    destroyActivePandaChatWidget(widget ?? undefined);
    expect(widget?.destroy).toHaveBeenCalledTimes(1);
  });

  it("refreshes identity in place and fails closed when authentication breaks", async () => {
    const widget = await activatePandaChatWidget(SESSION);
    expect(widget).not.toBeNull();

    widget!.signIn = jest
      .fn()
      .mockResolvedValueOnce({ lifecycle: "ready", auth: "error" });

    await expect(refreshPandaChatWidget(widget!, SESSION)).resolves.toBe(false);
    expect(widget?.destroy).toHaveBeenCalledTimes(1);
  });

  it("loads the trusted script without sharing the style nonce", async () => {
    delete window.PandaChatWidget;
    const activation = activatePandaChatWidget(SESSION);
    const script = document.querySelector<HTMLScriptElement>(
      "#intelligence-hub-panda-chat-loader",
    );
    expect(script?.src).toBe(
      "https://chat.salespanda.app/vendor/panda-chat-widget-loader.js",
    );
    expect(script?.hasAttribute("nonce")).toBe(false);
    script?.dispatchEvent(new Event("error"));
    await expect(activation).rejects.toThrow(
      "Panda Chat loader failed to load",
    );
  });

  it("rejects a foreign script origin even if the widget has loaded", async () => {
    await expect(
      activatePandaChatWidget({
        ...SESSION,
        baseUrl: "https://chat.salespanda.app.example.org",
      }),
    ).rejects.toThrow("Untrusted Panda Chat origin");
    expect(createdWidgets).toHaveLength(0);
  });

  it.each([
    { baseUrl: "https://example.org" },
    { publicKey: "rotated-key" },
    { issuer: "urn:metabase:other-site" },
  ])(
    "does not forward refresh tokens to a stale widget after a config change (%j)",
    async (change) => {
      const widget = await activatePandaChatWidget(SESSION);
      expect(widget).not.toBeNull();
      await expect(
        refreshPandaChatWidget(widget!, {
          ...SESSION,
          ...change,
          identityToken: "new.jwt.token",
        }),
      ).resolves.toBe(false);
      expect(widget?.signIn).toHaveBeenCalledTimes(1);
      expect(widget?.destroy).toHaveBeenCalledTimes(1);
    },
  );

  it("uses a launcher-free authenticated instance for connection tests", async () => {
    const liveWidget = await activatePandaChatWidget(SESSION);

    await testPandaChatConnection(SESSION);

    const testWidget = createdWidgets[1];
    expect(liveWidget?.destroy).toHaveBeenCalledTimes(1);
    expect(testWidget.init).toHaveBeenCalledWith({
      publicKey: SESSION.publicKey,
      baseUrl: SESSION.baseUrl,
      launcher: false,
      styleNonce: "test-csp-nonce",
    });
    expect(testWidget.signIn).toHaveBeenCalledWith({
      token: SESSION.identityToken,
    });
    expect(testWidget.destroy).toHaveBeenCalledTimes(1);
  });

  it("destroys an owned widget when cleanup happens during initialization", async () => {
    let resolveInit!: (state: {
      lifecycle: "ready";
      auth: "anonymous";
    }) => void;
    const init = new Promise<{ lifecycle: "ready"; auth: "anonymous" }>(
      (resolve) => {
        resolveInit = resolve;
      },
    );
    const widget = createWidget();
    widget.init.mockReturnValue(init);
    jest.mocked(window.PandaChatWidget!.create).mockReturnValueOnce(widget);

    const activation = activatePandaChatWidget(SESSION);
    await Promise.resolve();

    destroyActivePandaChatWidget();
    expect(widget.destroy).toHaveBeenCalledTimes(1);

    resolveInit({ lifecycle: "ready", auth: "anonymous" });
    await expect(activation).resolves.toBeNull();
    expect(widget.signIn).not.toHaveBeenCalled();
  });

  it("destroys an owned widget when cleanup happens during authentication", async () => {
    let resolveSignIn!: (state: {
      lifecycle: "ready";
      auth: "authenticated";
    }) => void;
    const signIn = new Promise<{
      lifecycle: "ready";
      auth: "authenticated";
    }>((resolve) => {
      resolveSignIn = resolve;
    });
    const widget = createWidget();
    widget.signIn.mockReturnValue(signIn);
    jest.mocked(window.PandaChatWidget!.create).mockReturnValueOnce(widget);

    const activation = activatePandaChatWidget(SESSION);
    await Promise.resolve();
    await Promise.resolve();
    expect(widget.signIn).toHaveBeenCalledTimes(1);

    destroyActivePandaChatWidget();
    expect(widget.destroy).toHaveBeenCalledTimes(1);

    resolveSignIn({ lifecycle: "ready", auth: "authenticated" });
    await expect(activation).resolves.toBeNull();
  });

  it("fails closed and destroys the widget when authentication times out", async () => {
    jest.useFakeTimers();
    try {
      const widget = createWidget();
      widget.signIn.mockReturnValue(new Promise(() => undefined));
      jest.mocked(window.PandaChatWidget!.create).mockReturnValueOnce(widget);

      const activation = activatePandaChatWidget(SESSION);
      await Promise.resolve();
      await Promise.resolve();
      expect(widget.signIn).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(10_000);
      await expect(activation).rejects.toThrow(
        "Panda Chat authentication timed out",
      );
      expect(widget.destroy).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
