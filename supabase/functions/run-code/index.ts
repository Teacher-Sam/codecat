const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: cors });
}

const host = "judge0-ce.p.rapidapi.com";
const languages = new Set([54, 62]);

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("RAPIDAPI_KEY");
  const limit = Number(Deno.env.get("JUDGE0_DAILY_LIMIT"));
  if (!url || !serviceKey || !apiKey || !Number.isSafeInteger(limit) || limit < 1) {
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
    const quota = await fetch(`${url}/rest/v1/rpc/reserve_judge0_run`, {
      method: "POST",
      headers: {
        apikey: serviceKey, Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ student: user.id, daily_limit: limit }),
      signal: AbortSignal.timeout(5000),
    });
    if (!quota.ok) return reply({ error: "執行額度檢查失敗，請聯絡管理員" }, 503);
    if (await quota.json() !== true) {
      return reply({ error: "今日執行額度已用完，請明天再試" }, 429);
    }

    const response = await fetch(`https://${host}/submissions?base64_encoded=true&wait=true`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RapidAPI-Host": host,
        "X-RapidAPI-Key": apiKey,
      },
      body: JSON.stringify({
        language_id: body.language_id, source_code: body.source_code, stdin: body.stdin,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 401 || response.status === 403) {
      return reply({ error: "Judge0 授權失敗，請聯絡管理員檢查訂閱和金鑰" }, 503);
    }
    if (response.status === 429) return reply({ error: "Judge0 請求過多，請稍後再試" }, 429);
    if (!response.ok) return reply({ error: "Judge0 暫時無法執行程式，請稍後再試" }, 502);
    const result = await response.json();
    if (!result.status?.id || result.status.id <= 2 || result.status.id === 13) {
      return reply({ error: "Judge0 未回傳執行結果，請稍後再試" }, 502);
    }
    return reply({
      status: result.status, stdout: result.stdout, stderr: result.stderr,
      compile_output: result.compile_output,
    });
  } catch {
    return reply({ error: "執行服務連線失敗或逾時，請稍後再試" }, 503);
  }
});
