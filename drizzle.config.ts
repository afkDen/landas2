import { defineConfig } from 'drizzle-kit';

// Migrations run as the Neon owner role (DATABASE_URL_UNPOOLED) and nowhere else.
// The schema is written by the database task (T021); this file only points at it.
export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: './db/migrations',
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? '' },
});
