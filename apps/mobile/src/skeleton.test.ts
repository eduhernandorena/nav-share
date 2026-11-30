import { describe, expect, it } from "vitest";
import { MOBILE_APP_NAME } from "./skeleton";

describe("mobile app skeleton", () => {
  it("identifies the Expo sender app", () => {
    expect(MOBILE_APP_NAME).toBe("Live Trip Link");
  });
});
