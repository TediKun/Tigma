export const config = {
  runtime: 'edge',
};

export default async function handler(): Promise<Response> {
  return new Response(
    JSON.stringify({
      ok: true,
      service: 'tigma-vercel-edge-proxy',
      mode: 'vercel',
      timestamp: Date.now(),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
}
