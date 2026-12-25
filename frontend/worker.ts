interface AssetsFetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsFetcher;
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env?.ASSETS) {
      return new Response("Static assets binding is not configured.", {
        status: 500,
      });
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;
