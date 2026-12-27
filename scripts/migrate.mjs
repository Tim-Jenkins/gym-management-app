import { migrate } from "./database.mjs";

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  process.stderr.write("migrate: set DATABASE_URL_UNPOOLED or DATABASE_URL to the database to migrate.\n");
  process.exit(1);
}
await migrate(url);
process.stdout.write("migrate: database is up to date\n");
