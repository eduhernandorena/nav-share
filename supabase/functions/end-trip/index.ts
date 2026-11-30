import { createEndTripHandler, readRuntimeEnv } from "../_shared/handlers.ts";

Deno.serve(createEndTripHandler({ env: readRuntimeEnv() }));
