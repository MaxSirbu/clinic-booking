import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig();
const app = await buildApp({ config, now: () => new Date() });

await app.listen({ host: config.host, port: config.port });
console.log(`Listening on http://localhost:${config.port}`);
