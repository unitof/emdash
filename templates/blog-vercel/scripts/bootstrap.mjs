import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Kysely } from "kysely";

import { createDialect } from "emdash/db/postgres";
import { runMigrations } from "emdash/db";
import { applySeed, validateSeed } from "emdash/seed";
import { createStorage as createBlobStorage } from "emdash/storage/blob";

const cwd = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = resolve(cwd, "seed/seed.json");
const connectionString = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
const seedOnly = process.argv.includes("--seed-only");

if (!connectionString) {
	console.error("POSTGRES_URL or DATABASE_URL is required for templates/blog-vercel bootstrap.");
	process.exit(1);
}

const db = new Kysely({
	dialect: createDialect({ connectionString }),
});

try {
	if (!seedOnly) {
		console.log("[bootstrap] Running migrations");
		await runMigrations(db);
	}

	console.log("[bootstrap] Loading seed");
	const seed = JSON.parse(await readFile(seedPath, "utf-8"));
	const validation = validateSeed(seed);

	if (!validation.valid) {
		for (const error of validation.errors) {
			console.error(`[bootstrap] Invalid seed: ${error}`);
		}
		process.exit(1);
	}

	for (const warning of validation.warnings) {
		console.warn(`[bootstrap] ${warning}`);
	}

	const storage = createBlobStorage({
		access: "public",
		token: process.env.BLOB_READ_WRITE_TOKEN,
	});

	console.log("[bootstrap] Applying seed");
	await applySeed(db, seed, {
		includeContent: true,
		onConflict: "skip",
		storage,
	});

	console.log("[bootstrap] Complete");
} finally {
	await db.destroy();
}
