import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { lstatSync, readdirSync, readlinkSync, rmSync, symlinkSync } from "node:fs";

function isWithin(root, target) {
	return target === root || target.startsWith(`${root}${sep}`);
}

export function rewriteOutputSymlinks(sourceRoot, destinationRoot) {
	const sourceRootPath = resolve(sourceRoot);
	const destinationRootPath = resolve(destinationRoot);

	function visit(currentPath) {
		for (const entry of readdirSync(currentPath, { withFileTypes: true })) {
			const entryPath = join(currentPath, entry.name);

			if (entry.isDirectory()) {
				visit(entryPath);
				continue;
			}

			if (!entry.isSymbolicLink()) {
				continue;
			}

			const linkTarget = readlinkSync(entryPath);

			if (!isAbsolute(linkTarget)) {
				continue;
			}

			let rewrittenTargetPath = null;

			if (isWithin(sourceRootPath, linkTarget)) {
				rewrittenTargetPath = join(
					destinationRootPath,
					relative(sourceRootPath, linkTarget),
				);
			} else if (isWithin(destinationRootPath, linkTarget)) {
				rewrittenTargetPath = linkTarget;
			}

			if (!rewrittenTargetPath) {
				continue;
			}

			const relativeTargetPath = relative(dirname(entryPath), rewrittenTargetPath);

			rmSync(entryPath, { force: true });
			symlinkSync(relativeTargetPath || ".", entryPath);
		}
	}

	if (lstatSync(destinationRootPath).isDirectory()) {
		visit(destinationRootPath);
	}
}
