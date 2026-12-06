import { renderWithProviders, screen } from "__support__/ui";

import { TrialBanner } from "./TrialBanner";

function setup({
  daysRemaining,
  onClose,
}: {
  daysRemaining: number;
  onClose: () => void;
}) {
  return renderWithProviders(
    <div data-testid="trial-slot">
      <TrialBanner daysRemaining={daysRemaining} onClose={onClose} />
    </div>,
  );
}

describe("TrialBanner", () => {
  it("does not render removed trial banner UI", () => {
    setup({ daysRemaining: 6, onClose: jest.fn() });

    expect(screen.getByTestId("trial-slot")).toBeEmptyDOMElement();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
