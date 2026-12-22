import { NodeHttpServer } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpServer, HttpServerResponse } from "effect/http";
import { createStartupServer } from "./StartupServer.ts";

const status = (url: string) =>
  Effect.promise((signal) =>
    fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
    }),
  ).pipe(Effect.map((response) => response.status));

describe("createStartupServer", () => {
  it.live("answers 503 until the application serves, then steps aside", () =>
    Effect.gen(function* () {
      const server = yield* HttpServer.HttpServer;
      const url = HttpServer.formatAddress(server.address);
      assert.strictEqual(yield* status(url), 503);

      yield* HttpServer.serveEffect(
        Effect.succeed(HttpServerResponse.empty({ status: 204 })),
      );
      assert.strictEqual(yield* status(url), 204);
    }).pipe(
      Effect.provide(
        NodeHttpServer.layer(createStartupServer, {
          port: 0,
          host: "127.0.0.1",
        }),
      ),
      Effect.scoped,
    ),
  );
});
