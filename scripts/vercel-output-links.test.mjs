import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import { rewriteOutputSymlinks } from "./vercel-output-links.mjs";

test("rewriteOutputSymlinks converts absolute workspace links into deployable relative links", () => {
	const sandboxDir = mkdtempSync(join(tmpdir(), "emdash-vercel-links-"));
	const sourceOutputDir = join(sandboxDir, "source-output");
	const destinationOutputDir = join(sandboxDir, "destination-output");

	try {
		const sourcePackageDir = join(
			sourceOutputDir,
			"functions/_render.func/node_modules/.pnpm/react@19.2.4/node_modules/react",
		);
		const destinationPackageDir = join(
			destinationOutputDir,
			"functions/_render.func/node_modules/.pnpm/react@19.2.4/node_modules/react",
		);
		const destinationLinkDir = join(
			destinationOutputDir,
			"functions/_render.func/templates/blog-vercel/node_modules",
		);
		const destinationLinkPath = join(destinationLinkDir, "react");

		mkdirSync(sourcePackageDir, { recursive: true });
		mkdirSync(destinationPackageDir, { recursive: true });
		mkdirSync(destinationLinkDir, { recursive: true });
		writeFileSync(join(sourcePackageDir, "package.json"), '{"name":"react"}\n');
		writeFileSync(join(destinationPackageDir, "package.json"), '{"name":"react"}\n');
		symlinkSync(resolve(sourcePackageDir), destinationLinkPath);

		rewriteOutputSymlinks(sourceOutputDir, destinationOutputDir);

		const rewrittenTarget = readlinkSync(destinationLinkPath);
		const expectedRelativeTarget = relative(destinationLinkDir, destinationPackageDir);

		assert.equal(rewrittenTarget, expectedRelativeTarget);
		assert.equal(resolve(destinationLinkDir, rewrittenTarget), destinationPackageDir);
	} finally {
		rmSync(sandboxDir, { recursive: true, force: true });
	}
});
