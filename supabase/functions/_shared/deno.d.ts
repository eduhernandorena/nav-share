declare const Deno: {
  env: {
    get(name: string): string | undefined;
  };
  serve(handler: (request: Request) => Promise<Response>): void;
  test(name: string, fn: () => void | Promise<void>): void;
};
