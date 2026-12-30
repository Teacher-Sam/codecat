# 啟用 Java 與 C++ 執行服務

Java 和 C++ 共用 Supabase 的 `run-code`。每次執行或驗證一組測試會送出一次 Judge0 submission。

1. 在 [RapidAPI 的 Judge0 CE 定價頁](https://rapidapi.com/judge0-official/api/judge0-ce/pricing) 確認費用後訂閱。2026-12-30 查到 Basic 為按次收費，含 0 次免費執行，每次 0.0017 美元。複製該應用程式的 `X-RapidAPI-Key`。
2. 在 [Supabase 專案](https://supabase.com/dashboard/project/fqxbrnvmehickumytzhc) 的 SQL Editor 執行 [judge0_quota.sql](../supabase/judge0_quota.sql)。
3. 在 Edge Functions → Secrets 新增 `RAPIDAPI_KEY`，值為第一步取得的金鑰。新增 `JUDGE0_DAILY_LIMIT`，值為全班每天共用的正整數上限。兩個值都必須設定。金鑰只填在 Supabase Secrets。
4. 在 Edge Functions 選擇透過編輯器部署新函式，名稱填 `run-code`。把 [index.ts](../supabase/functions/run-code/index.ts) 貼到編輯器並部署。關閉舊版 JWT 驗證選項，函式會向 Supabase Auth 驗證每次請求的使用者。
5. 登入網站，在 Java 和 C++ 的「三數相加」各執行一次。輸入三行 `2`、`3`、`6`，預期輸出 `11`。確認後再試「全部驗證」。

上限按臺北時間每天零時重置。每次向 Judge0 送出前先保留一次額度，逾時或服務失敗也會計入。上限只涵蓋此專案的請求。若設定為 500，按上述費率估算每天最多約 0.85 美元，實際帳單以 RapidAPI 為準。
