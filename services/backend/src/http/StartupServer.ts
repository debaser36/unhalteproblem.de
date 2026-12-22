import { createServer, type RequestListener, type Server } from "node:http";

const notReadyYet: RequestListener = (_request, response) => {
  response.writeHead(503, { "retry-after": "1", connection: "close" }).end();
};

/**
 * A Node server that answers 503 until the application takes its requests.
 *
 * `NodeHttpServer` opens the port first and attaches its `request` listener
 * once the whole application is built, which includes the migrations. Node
 * accepts a request that arrives in between but never answers it, so a probe
 * without a timeout (`stack up`, the container's healthcheck) hangs forever.
 */
export const createStartupServer = (): Server => {
  const server = createServer(notReadyYet);
  const handOver = (event: string | symbol) => {
    if (event !== "request") return;
    server.off("newListener", handOver);
    server.off("request", notReadyYet);
  };
  return server.on("newListener", handOver);
};
