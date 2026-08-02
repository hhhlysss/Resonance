# GitHub 建立倉庫 — 點哪裡（超詳細）

下面只講 **GitHub 網站上要按什麼**。做完後，再回到 Cursor／終端機上傳程式。

---

## 一、註冊／登入 GitHub

1. 用瀏覽器打開：https://github.com  
2. 若還沒帳號：右上角按 **Sign up**，用電郵註冊並驗證  
3. 若已有帳號：右上角按 **Sign in** 登入  

---

## 二、新建一個空倉庫（Repository）

1. 登入後，看畫面**右上角**  
2. 找到一個 **＋** 號 → 點它  
3. 在選單裡點 **New repository**  

（另一種：左邊綠色按鈕 **New**，或打開 https://github.com/new ）

---

## 三、填寫倉庫設定（重要）

會看到建立倉庫的表單，請這樣填：

| 項目 | 你要怎麼做 |
|------|------------|
| **Repository name** | 自己取名，例如：`xinsheng-qinhang`（只能用英文、數字、連字號） |
| **Description** | 可留空，或寫「心聲琴行排課系統」 |
| **Public / Private** | 選 **Private**（只有你看得到，較安全）或 **Public** 皆可 |
| **Add a README file** | **不要勾** |
| **Add .gitignore** | **不要選**（專案裡已有） |
| **Choose a license** | **不要選** |

畫面底部按綠色大按鈕：

### **Create repository**

---

## 四、建立成功後會看到什麼

會進入一個幾乎空白的倉庫頁面，中間有一段說明，標題類似：

**…or push an existing repository from the command line**

下面會有幾行黑色指令，長得像：

```bash
git remote add origin https://github.com/你的使用者名稱/xinsheng-qinhang.git
git branch -M main
git push -u origin main
```

請做兩件事：

1. **複製**整段「push an existing repository」的指令（或至少記住你的網址）  
2. 網址格式是：  
   `https://github.com/你的使用者名稱/倉庫名.git`  
   例如：`https://github.com/hailey123/xinsheng-qinhang.git`

把這個網址存起來，下一步在電腦終端機要用。

---

## 五、在你的 Mac 上傳程式（終端機）

1. 打開 **終端機（Terminal）**  
2. **一行一行**複製貼上執行（倉庫網址請改成你的）：

```bash
cd "/Users/hlys/Cursor Workspace/qinhang-scheduler"
```

```bash
git init
```

```bash
git add .
```

```bash
git commit -m "First upload xinsheng qinhang"
```

若出現「Please tell me who you are」，再執行下面兩行（改成你的名字和電郵）：

```bash
git config user.email "你的電郵@example.com"
git config user.name "你的名字"
```

然後再執行一次：

```bash
git commit -m "First upload xinsheng qinhang"
```

接著（**網址務必換成你的**）：

```bash
git remote add origin https://github.com/你的使用者名稱/倉庫名.git
```

```bash
git branch -M main
```

```bash
git push -u origin main
```

3. 若跳出登入視窗：用 GitHub 帳號登入  
4. 若要 **Personal Access Token**（密碼欄貼 Token，不是登入密碼）：  
   - GitHub 右上角頭像 → **Settings**  
   - 左欄最下面 **Developer settings**  
   - **Personal access tokens** → **Tokens (classic)**  
   - **Generate new token (classic)**  
   - Note 填：`upload`  
   - 勾選 **repo**  
   - 按 **Generate token**  
   - **立刻複製**那串 `ghp_...`（只顯示一次）  
   - `git push` 時，密碼處貼上這串 Token  

5. 成功後，重新整理 GitHub 倉庫頁面，應能看到 `app.py`、`templates` 等檔案  

---

## 六、接下來接到雲端（Railway）

程式已在 GitHub 後：

1. 打開 https://railway.app → 用 **Login with GitHub**  
2. 按 **New Project**  
3. 選 **Deploy from GitHub repo**  
4. 若要授權：按 **Configure GitHub App** → 選你的帳號 → 勾選剛建的倉庫 → **Save**  
5. 回到 Railway，點你的倉庫名稱開始部署  
6. 點進服務 → **Variables** → **+ New Variable**，新增：

   - `SECRET_KEY` = （隨便一長串英文數字）  
   - `ADMIN_USERNAME` = `admin`  
   - `ADMIN_PASSWORD` = （你自己想的密碼）  
   - `FLASK_ENV` = `production`  

7. 左側 **+ Create** → **Database** → **Add PostgreSQL**（建議）  
8. 上方 **Settings** → **Networking** → **Generate Domain**  
9. 用產生的 `https://…..up.railway.app` 在手機／電腦開啟  

更完整說明也可看同資料夾的 `DEPLOY.md`。

---

## 常見卡住的地方

| 情況 | 怎麼辦 |
|------|--------|
| 找不到 New repository | 打開 https://github.com/new |
| Create repository 是灰的 | Repository name 可能已存在或有中文／空格，改成英文名 |
| push 要密碼失敗 | 用 Personal Access Token，不要用 GitHub 登入密碼 |
| remote origin already exists | 執行：`git remote remove origin` 再重新 `git remote add origin …` |

---

做完「第五步 push 成功」後，把你的倉庫網址（例如 `https://github.com/xxx/xinsheng-qinhang`）傳給我，我可以再一步步帶你對 Railway 畫面該按哪裡。
