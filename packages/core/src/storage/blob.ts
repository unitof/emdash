/**
 * Vercel Blob storage implementation
 *
 * Uses the official `@vercel/blob` SDK for server-side uploads and reads.
 * This adapter intentionally relies on EmDash's direct-to-server upload flow
 * instead of generating client-side signed upload URLs.
 */

import { del, head, list, put } from "@vercel/blob";
import { z } from "zod";

import type {
	Storage,
	VercelBlobStorageConfig,
	UploadResult,
	DownloadResult,
	ListResult,
	ListOptions,
	SignedUploadUrl,
	SignedUploadOptions,
} from "./types.js";
import { EmDashStorageError } from "./types.js";

const ENV_KEYS = {
	token: "BLOB_READ_WRITE_TOKEN",
} as const satisfies Record<"token", string>;

const DEFAULT_ACCESS = "public" as const satisfies NonNullable<VercelBlobStorageConfig["access"]>;
const READONLY_ROUTES_BASE = "/_emdash/api/media/file";

const blobConfigSchema = z.object({
	access: z.literal("public").optional(),
	token: z.string().optional(),
});

function fail(message: string): never {
	throw new EmDashStorageError(message, "MISSING_BLOB_CONFIG");
}

function resolveVercelBlobConfig(
	partial: Record<string, unknown>,
): Required<Pick<VercelBlobStorageConfig, "access">> & Pick<VercelBlobStorageConfig, "token"> {
	const raw: Record<string, unknown> = {
		access: partial.access ?? DEFAULT_ACCESS,
	};

	const explicitToken = partial.token;
	if (typeof explicitToken === "string" && explicitToken.length > 0) {
		raw.token = explicitToken;
	} else {
		const envToken = typeof process !== "undefined" && process.env ? process.env[ENV_KEYS.token] : undefined;
		if (envToken) raw.token = envToken;
	}

	const result = blobConfigSchema.safeParse(raw);
	if (!result.success) {
		const issue = result.error.issues[0];
		fail(issue ? `blob() config ${issue.message}` : "blob() config validation failed");
	}

	return {
		access: result.data.access ?? DEFAULT_ACCESS,
		token: result.data.token,
	};
}

function isNotFoundError(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	return (
		error.message.includes("not found") ||
		error.message.includes("NOT_FOUND") ||
		error.message.includes("BlobNotFoundError")
	);
}

async function normalizeBody(
	body: Buffer | Uint8Array | ReadableStream<Uint8Array>,
): Promise<Buffer> {
	if (body instanceof Buffer) return body;
	if (!(body instanceof ReadableStream)) return Buffer.from(body);

	const chunks: Uint8Array[] = [];
	const reader = body.getReader();
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
	}

	return Buffer.concat(chunks);
}

/**
 * Vercel Blob storage implementation.
 */
export class VercelBlobStorage implements Storage {
	constructor(
		private readonly config: Required<Pick<VercelBlobStorageConfig, "access">> &
			Pick<VercelBlobStorageConfig, "token">,
	) {}

	private get commandOptions() {
		return this.config.token ? { token: this.config.token } : {};
	}

	async upload(options: {
		key: string;
		body: Buffer | Uint8Array | ReadableStream<Uint8Array>;
		contentType: string;
	}): Promise<UploadResult> {
		try {
			const body = await normalizeBody(options.body);
			await put(options.key, body, {
				...this.commandOptions,
				access: this.config.access,
				addRandomSuffix: false,
				contentType: options.contentType,
			});

			return {
				key: options.key,
				url: this.getPublicUrl(options.key),
				size: body.length,
			};
		} catch (error) {
			throw new EmDashStorageError(`Failed to upload file: ${options.key}`, "UPLOAD_FAILED", error);
		}
	}

	async download(key: string): Promise<DownloadResult> {
		try {
			const blob = await head(key, this.commandOptions);
			const response = await fetch(blob.downloadUrl ?? blob.url);

			if (!response.ok || !response.body) {
				throw new EmDashStorageError(`Failed to download file: ${key}`, "DOWNLOAD_FAILED");
			}

			const contentLength = response.headers.get("content-length");
			return {
				body: response.body,
				contentType: blob.contentType || response.headers.get("content-type") || "application/octet-stream",
				size: blob.size ?? (contentLength ? Number(contentLength) : 0),
			};
		} catch (error) {
			if (isNotFoundError(error)) {
				throw new EmDashStorageError(`File not found: ${key}`, "NOT_FOUND", error);
			}
			throw new EmDashStorageError(`Failed to download file: ${key}`, "DOWNLOAD_FAILED", error);
		}
	}

	async delete(key: string): Promise<void> {
		try {
			await del(key, this.commandOptions);
		} catch (error) {
			if (!isNotFoundError(error)) {
				throw new EmDashStorageError(`Failed to delete file: ${key}`, "DELETE_FAILED", error);
			}
		}
	}

	async exists(key: string): Promise<boolean> {
		try {
			await head(key, this.commandOptions);
			return true;
		} catch (error) {
			if (isNotFoundError(error)) {
				return false;
			}
			throw new EmDashStorageError(`Failed to check file existence: ${key}`, "HEAD_FAILED", error);
		}
	}

	async list(options: ListOptions = {}): Promise<ListResult> {
		try {
			const response = await list({
				...this.commandOptions,
				prefix: options.prefix,
				limit: options.limit,
				cursor: options.cursor,
			});

			return {
				files: response.blobs.map((blob) => ({
					key: blob.pathname,
					size: blob.size,
					lastModified: blob.uploadedAt,
				})),
				nextCursor: response.cursor || undefined,
			};
		} catch (error) {
			throw new EmDashStorageError("Failed to list files", "LIST_FAILED", error);
		}
	}

	async getSignedUploadUrl(_options: SignedUploadOptions): Promise<SignedUploadUrl> {
		throw new EmDashStorageError(
			"Vercel Blob uploads use EmDash's direct upload endpoint. Signed client upload URLs are not supported by this adapter.",
			"NOT_SUPPORTED",
		);
	}

	getPublicUrl(key: string): string {
		return `${READONLY_ROUTES_BASE}/${key}`;
	}
}

/**
 * Create Vercel Blob storage adapter.
 * This is the factory function called at runtime.
 */
export function createStorage(config: Record<string, unknown>): Storage {
	return new VercelBlobStorage(resolveVercelBlobConfig(config));
}
