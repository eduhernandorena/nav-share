import { it } from "vitest";
import { endpointTestCases } from "../supabase/functions/_shared/endpoint_test_cases.ts";

for (const { name, run } of endpointTestCases) {
  it(name, run);
}
