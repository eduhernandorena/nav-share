import { endpointTestCases } from "./endpoint_test_cases.ts";

for (const { name, run } of endpointTestCases) {
  Deno.test(name, run);
}
