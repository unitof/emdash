import { cpSync, existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { rewriteOutputSymlinks } from "./vercel-output-links.mjs";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const templateDir = resolve(rootDir, "templates/blog-vercel");
const templateOutputDir = resolve(templateDir, ".vercel/output");
const rootOutputDir = resolve(rootDir, ".vercel/output");

function run(command, args, cwd = rootDir) {
	const result = spawnSync(command, args, {
		cwd,
		stdio: "inherit",
		env: process.env,
	});

	if (result.status !== 0) {
		process.exit(result.status ?? 1);
	}
}

console.log("[vercel-build] Building workspace packages");
run("pnpm", ["build"]);

console.log("[vercel-build] Bootstrapping Vercel blog template");
run("pnpm", ["bootstrap"], templateDir);

console.log("[vercel-build] Building Vercel blog template");
run("pnpm", ["build"], templateDir);

if (!existsSync(templateOutputDir)) {
	console.error(`[vercel-build] Missing template output: ${templateOutputDir}`);
	process.exit(1);
}

rmSync(rootOutputDir, { recursive: true, force: true });
cpSync(templateOutputDir, rootOutputDir, { recursive: true });
rewriteOutputSymlinks(templateOutputDir, rootOutputDir);

console.log("[vercel-build] Promoted templates/blog-vercel/.vercel/output to repo root");
