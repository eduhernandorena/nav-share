import { createGetSharedTripHandler, readRuntimeEnv } from "../_shared/handlers.ts";

Deno.serve(createGetSharedTripHandler({ env: readRuntimeEnv() }));
