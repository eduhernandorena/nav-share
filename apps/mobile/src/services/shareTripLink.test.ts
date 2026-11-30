import { beforeEach, describe, expect, it, vi } from "vitest";

const { nativeShare } = vi.hoisted(() => ({
  nativeShare: vi.fn(async () => ({ action: "sharedAction" })),
}));

vi.mock("react-native", () => ({
  Share: { share: nativeShare },
}));

import { shareTripLink } from "./shareTripLink";

describe("shareTripLink", () => {
  beforeEach(() => {
    nativeShare.mockClear();
  });

  it("opens the native share sheet with the bearer link", async () => {
    const url = "https://viewer.example/t/high-entropy-token";

    await shareTripLink(url);

    expect(nativeShare).toHaveBeenCalledWith(
      { message: url, url },
      { dialogTitle: "Share live trip link" },
    );
  });
});
