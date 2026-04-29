export const prerender = false;

export const GET = () =>
	new Response(JSON.stringify({ ok: true, service: "emdash-blog-vercel" }), {
		status: 200,
		headers: {
			"Content-Type": "application/json",
			"Cache-Control": "no-store",
		},
	});
