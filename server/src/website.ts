import { existsSync } from "node:fs";
import { sep } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import type { App } from "./app.ts";
import { notFound } from "./errors.ts";

const BUILT_WEBSITE = fileURLToPath(new URL("../../web/dist", import.meta.url));

/** In production the same server also hands out the built website. */
export async function serveWebsite(app: App, folder = BUILT_WEBSITE) {
  const built = existsSync(folder);
  if (built) {
    await app.register(fastifyStatic, {
      root: folder,
      cacheControl: false,
      setHeaders: (reply, path) => {
        // Files in assets/ get a new name whenever they change, so browsers may keep them.
        const forever = path.includes(`${sep}assets${sep}`);
        reply.header("cache-control", forever ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === "GET" && !request.url.startsWith("/api/");
    // Addresses such as /appointments exist only inside the website, which finds the right page.
    if (built && isPage) return reply.sendFile("index.html");
    throw notFound({ en: "This address does not exist.", ro: "Adresa nu există." });
  });
}
