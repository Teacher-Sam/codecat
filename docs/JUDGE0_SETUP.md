# 啟用 Java 與 C++ 執行服務

在 [Supabase 專案](https://supabase.com/dashboard/project/fqxbrnvmehickumytzhc) 的 Edge Functions → Secrets 設定 `ONLINECOMPILER_API_KEY`，值為 [OnlineCompiler.io](https://api.onlinecompiler.io/) 的金鑰。

在專案根目錄用 PowerShell 執行，先登入，再依序部署資料庫與函式。

```powershell
$env:NODE_OPTIONS = '--use-system-ca'
npx --yes supabase@latest login
npx --yes supabase@latest db query --remote=fqxbrnvmehickumytzhc --file supabase/judge0_quota.sql --yes
npx --yes supabase@latest functions deploy run-code --remote=fqxbrnvmehickumytzhc --use-api --no-verify-jwt
```

函式會向 Supabase Auth 驗證每次請求。也可在 SQL Editor 執行 [judge0_quota.sql](../supabase/judge0_quota.sql)，再用 Edge Functions 編輯器部署 [index.ts](../supabase/functions/run-code/index.ts) 為 `run-code`，關閉舊版 JWT 驗證選項。

Java 和 C++ 共用每分鐘 60 次與同時 4 次的上限。每組測試算一次執行。額滿時最多等待約 65 秒。每月用量請查看 [OnlineCompiler.io 方案](https://onlinecompiler.io/pricing)。

部署後登入網站，在 Java 和 C++ 的「三數相加」各執行一次。輸入三行 `2`、`3`、`6`，預期輸出 `11`。確認後再試「全部驗證」。
