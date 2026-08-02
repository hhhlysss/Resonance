# 心聲琴行 — 雲端部署說明（Render / Railway）

專案已支援雲端啟動（gunicorn + 環境變數）。下面用**最常見、最穩**的流程：先上傳 GitHub，再接到雲端。

---

## 準備（只需做一次）

### 1. 註冊帳號

- [GitHub](https://github.com/signup)（放程式碼）
- 二選一雲端：
  - [Railway](https://railway.app)（建議新手，介面較直覺）
  - [Render](https://render.com)

### 2. 把專案放到 GitHub

在 Mac「終端機」執行（路徑請對應你的專案）：

```bash
cd "/Users/hlys/Cursor Workspace/qinhang-scheduler"
git init
git add .
git commit -m "Prepare xinsheng qinhang for cloud deploy"
```

然後到 GitHub 網站 → **New repository** → 建立空倉庫（不要勾 README）→ 依頁面提示執行：

```bash
git remote add origin https://github.com/你的帳號/倉庫名.git
git branch -M main
git push -u origin main
```

（若要求登入，用 GitHub 帳密或 Personal Access Token。）

---

## 方法 A：Railway（建議）

1. 開啟 [railway.app](https://railway.app) → Login with GitHub  
2. **New Project** → **Deploy from GitHub repo** → 選這個倉庫  
3. 部署完成後，進入專案 → **Variables**，新增：

| 變數名 | 建議值 |
|--------|--------|
| `SECRET_KEY` | 隨便一長串亂碼（例如用密碼產生器） |
| `ADMIN_USERNAME` | `admin` |
| `ADMIN_PASSWORD` | **請設成你自己的強密碼** |
| `FLASK_ENV` | `production` |

4. （建議）再加一個 **Postgres** 資料庫：  
   - **+ New** → **Database** → **PostgreSQL**  
   - 在 Web 服務 Variables 裡確認有 `DATABASE_URL`（Railway 常會自動連上）  
5. **Settings** → **Networking** → **Generate Domain**  
6. 用產生的 `https://xxxx.up.railway.app` 開啟即可  

之後只要 `git push`，Railway 會自動重新部署。

---

## 方法 B：Render

1. 開啟 [render.com](https://render.com) → Sign up with GitHub  
2. **New** → **Web Service** → 連到你的倉庫  
3. 設定：

| 項目 | 值 |
|------|-----|
| Runtime | Python |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `gunicorn app:app --bind 0.0.0.0:$PORT --workers 2` |

4. **Environment** 新增：

| 變數名 | 值 |
|--------|-----|
| `SECRET_KEY` | 長亂碼 |
| `ADMIN_USERNAME` | `admin` |
| `ADMIN_PASSWORD` | 你自己的強密碼 |
| `PYTHON_VERSION` | `3.11.11` |

5. （強烈建議）**New** → **PostgreSQL** → 建立後，在 Web Service 加上：  
   `DATABASE_URL` = 資料庫的 Internal Database URL  
6. Create Web Service → 等 Deploy 成功  
7. 用 `https://你的服務名.onrender.com` 開啟  

注意：Render **免費方案**閒置後可能休眠，第一次開啟會慢一點；資料請用 Postgres，不要只靠暫存硬碟。

---

## 部署後檢查

1. 打開雲端網址 → 登入頁出現  
2. 用你設的 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 登入  
3. 新增老師、課程、學生，確認重整後資料還在  

---

## 常見問題

**Q：還能在自己電腦跑嗎？**  
可以。本機繼續 `python3 app.py` 即可，不受雲端影響（兩套資料分開）。

**Q：本機測試資料會自動上去嗎？**  
不會。雲端是空的新資料庫，需重新建立老師／學生，或之後再做匯入。

**Q：忘記改密碼？**  
到 Railway / Render 的 Environment Variables 改 `ADMIN_PASSWORD`，重新 Deploy。

**Q：Google Sites 能取代嗎？**  
不能。Google Sites 無法跑這套後端系統。

---

若你希望我在 Cursor 裡直接幫你 `git init`、寫好 commit，你只要自己到 GitHub 建立倉庫並貼連結給我，我可以繼續協助 push 與核對設定。
