import { createUpdateLocationHandler, readRuntimeEnv } from "../_shared/handlers.ts";

Deno.serve(createUpdateLocationHandler({ env: readRuntimeEnv() }));
