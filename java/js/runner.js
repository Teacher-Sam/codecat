const Runner = {
  normalizeOutput(text) {
    if (text == null) return "";
    return String(text).replace(/\r\n/g, "\n").trimEnd();
  },

  utf8ToBase64(text) {
    if (!text) return "";
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  },

  base64ToUtf8(b64) {
    if (!b64) return "";
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  },

  async run(sourceCode, stdin) {
    const client = UserAccount.getClient();
    const session = await client?.auth.getSession();
    const token = session?.data?.session?.access_token;
    if (!token) throw new Error("請先登入再執行程式");

    let response;
    try {
      response = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/run-code`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_code: this.utf8ToBase64(sourceCode),
          language_id: CONFIG.JAVA_LANGUAGE_ID,
          stdin: this.utf8ToBase64(stdin || ""),
        }),
        signal: AbortSignal.timeout(105000),
      });
    } catch {
      throw new Error("執行服務連線失敗或逾時，請稍後再試");
    }
    const result = await response.json().catch(() => null);
    if (response.status === 404) throw new Error("執行服務尚未部署，請聯絡管理員");
    if (response.status === 401) throw new Error("請重新登入");
    if (!response.ok || !result?.status) {
      throw new Error(result?.error || "執行服務暫時無法使用，請稍後再試");
    }
    const stdout = this.base64ToUtf8(result.stdout);
    if (result.status.id === 3) return { ok: true, stdout };
    return {
      ok: false,
      stdout,
      compileError: result.status.id === 6,
      stderr: this.base64ToUtf8(result.compile_output) ||
        this.base64ToUtf8(result.stderr) || result.status.description || "執行失敗",
    };
  },

  async evaluateTest(sourceCode, test, index) {
    const expected = this.normalizeOutput(test.output);
    const input = test.input || "";

    try {
      const result = await this.run(sourceCode, input);
      const actual = this.normalizeOutput(result.stdout);

      if (!result.ok) {
        return {
          index: index + 1,
          pass: false,
          input,
          expected,
          actual,
          error: result.stderr,
          stop: result.compileError,
        };
      }

      return {
        index: index + 1,
        pass: actual === expected,
        input,
        expected,
        actual,
        error: actual === expected ? "" : "輸出與預期不符",
      };
    } catch (error) {
      return {
        index: index + 1,
        pass: false,
        input,
        expected,
        actual: "",
        error: error.message,
        stop: true,
      };
    }
  },

  async runOneTest(sourceCode, test, index) {
    return this.evaluateTest(sourceCode, test, index);
  },

  async runTests(sourceCode, tests) {
    const results = [];
    for (let i = 0; i < tests.length; i++) {
      const result = await this.evaluateTest(sourceCode, tests[i], i);
      results.push(result);
      if (result.stop) break;
    }
    return results;
  },
};
