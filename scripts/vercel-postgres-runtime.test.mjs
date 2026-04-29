import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const repoRoot = "/Users/jacob/repos/forks/emdash";
const coreDistDir = path.join(repoRoot, "packages/core/dist");
const CONNECTION_CHUNK_RE = /^connection-.*\.mjs$/;
const ENV_LINE_SPLIT_RE = /\r?\n/u;
const renderFunctionDir = path.join(repoRoot, ".vercel/output/functions/_render.func");
const renderFunctionTemplateNodeModulesDir = path.join(
	renderFunctionDir,
	"templates/blog-vercel/node_modules",
);
const renderFunctionPnpmDir = path.join(renderFunctionDir, "node_modules/.pnpm");
const localEnvPath = path.join(repoRoot, ".env.local");

function parseEnvFile(filePath) {
	if (!existsSync(filePath)) return {};

	const envEntries = {};
	const fileContents = readFileSync(filePath, "utf8");

	for (const line of fileContents.split(ENV_LINE_SPLIT_RE)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;

		const separatorIndex = trimmed.indexOf("=");
		if (separatorIndex === -1) continue;

		const key = trimmed.slice(0, separatorIndex).trim();
		let value = trimmed.slice(separatorIndex + 1).trim();

		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}

		envEntries[key] = value;
	}

	return envEntries;
}

test("core runtime bundle avoids static SQLite imports for non-SQLite builds", () => {
	execFileSync("pnpm", ["--filter", "emdash", "build"], {
		cwd: repoRoot,
		stdio: "pipe",
		env: process.env,
	});

	const middlewarePath = path.join(coreDistDir, "astro/middleware.mjs");
	const middlewareCode = readFileSync(middlewarePath, "utf8");
	assert.equal(
		middlewareCode.includes('../index.mjs'),
		false,
		"Astro middleware should not import the root barrel as a side effect",
	);

	const connectionFile = readdirSync(coreDistDir).find((entry) => CONNECTION_CHUNK_RE.test(entry));
	assert.ok(connectionFile, "expected a built connection chunk");

	const connectionCode = readFileSync(path.join(coreDistDir, connectionFile), "utf8");
	assert.equal(
		connectionCode.includes('from "better-sqlite3"') ||
			connectionCode.includes("from 'better-sqlite3'"),
		false,
		"connection chunk should lazy-load better-sqlite3 instead of importing it at module scope",
	);
});

test("vercel output traces the Postgres driver without tracing SQLite into the Vercel template", () => {
	const buildEnv = {
		...parseEnvFile(localEnvPath),
		...process.env,
	};

	execFileSync("pnpm", ["vercel:build"], {
		cwd: repoRoot,
		stdio: "pipe",
		env: buildEnv,
	});

	const pgLinkPath = path.join(renderFunctionTemplateNodeModulesDir, "pg");
	assert.equal(existsSync(pgLinkPath), true, "Vercel output should include a pg dependency link");
	assert.equal(
		existsSync(path.join(realpathSync(pgLinkPath), "package.json")),
		true,
		"pg dependency link should resolve to a traced package directory",
	);
	assert.equal(
		readdirSync(renderFunctionPnpmDir).some((entry) => entry.startsWith("pg@")),
		true,
		"Vercel output should include a traced pg package",
	);
	assert.equal(
		existsSync(path.join(renderFunctionTemplateNodeModulesDir, "better-sqlite3")),
		false,
		"Vercel template output should not trace better-sqlite3 for Postgres builds",
	);
	assert.equal(
		readdirSync(renderFunctionPnpmDir).some((entry) => entry.startsWith("better-sqlite3@")),
		false,
		"Vercel output should avoid tracing better-sqlite3 for Postgres builds",
	);
});
