// Starts the public demo: first adds the made-up clinic if the database is empty, then the server.
// This is a file and not a shell command because hosting services treat quotes differently.
await import("./seed.ts");
await import("./main.ts");
