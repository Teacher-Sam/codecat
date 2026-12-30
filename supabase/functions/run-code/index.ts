const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: cors });
}

const endpoint = "https://api.onlinecompiler.io/api/judge0/submissions?base64_encoded=true&wait=true";
const languages = new Set([54, 62]);

async function slot(url: string, key: string, releaseId: string | null = null) {
  const response = await fetch(`${url}/rest/v1/rpc/compiler_slot`, {
    method: "POST",
    headers: {
      apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json",
    },
    body: JSON.stringify({ release_id: releaseId }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Slot unavailable");
  return await response.json();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("ONLINECOMPILER_API_KEY");
  if (!url || !serviceKey || !apiKey) {
    return reply({ error: "執行服務尚未完成設定" }, 503);
  }
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "請先登入" }, 401);

  try {
    const auth = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: serviceKey, Authorization: authorization },
      signal: AbortSignal.timeout(5000),
    });
    if (auth.status === 401 || auth.status === 403) return reply({ error: "請重新登入" }, 401);
    if (!auth.ok) return reply({ error: "登入驗證服務暫時無法使用" }, 503);
    const user = await auth.json();
    if (!user.id || user.is_anonymous) return reply({ error: "請先登入" }, 401);

    const body = await request.json().catch(() => null);
    if (!languages.has(body?.language_id) || typeof body.source_code !== "string" ||
        !body.source_code || body.source_code.length > 131072 ||
        typeof body.stdin !== "string" || body.stdin.length > 262144) {
      return reply({ error: "請檢查程式碼、輸入大小及語言設定" }, 400);
    }
    const deadline = Date.now() + 65000;
    let lease = await slot(url, serviceKey);
    while (lease === "busy" && Date.now() < deadline && !request.signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 500));
      lease = await slot(url, serviceKey);
    }
    if (lease === "busy") return reply({ error: "目前排隊人數較多，請稍後再試" }, 429);
    if (typeof lease !== "string" || !lease) return reply({ error: "執行額度檢查失敗" }, 503);
    try {
      if (request.signal.aborted) return reply({ error: "已取消執行" }, 408);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Auth-Token": apiKey,
        },
        body: JSON.stringify({
          language_id: body.language_id, source_code: body.source_code, stdin: body.stdin,
          wall_time_limit: 5,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 401 || response.status === 403) {
        return reply({ error: "OnlineCompiler.io 授權失敗，請聯絡管理員檢查金鑰" }, 503);
      }
      if (response.status === 429) return reply({ error: "執行服務忙碌或額度已用完，請稍後再試" }, 429);
      if (!response.ok) return reply({ error: "執行服務暫時無法使用，請稍後再試" }, 502);
      const result = await response.json();
      if (!result.status?.id || result.status.id <= 2 || result.status.id === 13) {
        return reply({ error: "未取得執行結果，請稍後再試" }, 502);
      }
      return reply({
        status: result.status, stdout: result.stdout, stderr: result.stderr,
        compile_output: result.compile_output,
      });
    } finally {
      await slot(url, serviceKey, lease).catch(() => { /* The lease expires automatically. */ });
    }
  } catch {
    return reply({ error: "執行服務連線失敗或逾時，請稍後再試" }, 503);
  }
});
