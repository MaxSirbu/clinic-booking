import type { App, Context } from "./app.ts";
import type { Language } from "./schemas.ts";

/** The same sentence in every language. A missing translation does not compile. */
export type Text = Record<Language, string>;

declare module "fastify" {
  interface FastifyRequest {
    language: Language;
  }
}

export const isLanguage = (value: unknown): value is Language => value === "en" || value === "ro";

/** The website sends the language it is showing, so errors can be answered in it. */
export function identifyLanguage(app: App, { config }: Context) {
  app.decorateRequest("language", "en");
  app.addHook("onRequest", async (request) => {
    const asked = request.headers["accept-language"]?.slice(0, 2);
    request.language = isLanguage(asked) ? asked : config.language;
  });
}
