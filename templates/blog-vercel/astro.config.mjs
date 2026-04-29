import react from "@astrojs/react";
import vercel from "@astrojs/vercel";
import { auditLogPlugin } from "@emdash-cms/plugin-audit-log";
import { defineConfig, fontProviders } from "astro/config";
import emdash, { blob } from "emdash/astro";
import { postgres } from "emdash/db";

const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;

if (!databaseUrl) {
	throw new Error(
		"templates/blog-vercel requires POSTGRES_URL or DATABASE_URL. Provision a Postgres integration before building.",
	);
}

export default defineConfig({
	output: "server",
	adapter: vercel(),
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			database: postgres({ connectionString: databaseUrl }),
			storage: blob({ access: "public" }),
			plugins: [auditLogPlugin()],
			maxUploadSize: 4 * 1024 * 1024,
		}),
	],
	fonts: [
		{
			provider: fontProviders.google(),
			name: "Inter",
			cssVariable: "--font-sans",
			weights: [400, 500, 600, 700],
			fallbacks: ["sans-serif"],
		},
		{
			provider: fontProviders.google(),
			name: "JetBrains Mono",
			cssVariable: "--font-mono",
			weights: [400, 500],
			fallbacks: ["monospace"],
		},
	],
	devToolbar: { enabled: false },
});
