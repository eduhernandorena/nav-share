import { describe, expect, it } from "vitest";
import { VIEWER_APP_NAME } from "./skeleton";

describe("viewer app skeleton", () => {
  it("identifies the Next.js public viewer", () => {
    expect(VIEWER_APP_NAME).toBe("Live Trip Link Viewer");
  });
});
