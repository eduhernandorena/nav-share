import { createStartTripHandler, readRuntimeEnv } from "../_shared/handlers.ts";

Deno.serve(createStartTripHandler({ env: readRuntimeEnv() }));
