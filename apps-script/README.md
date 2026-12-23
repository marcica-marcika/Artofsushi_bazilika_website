# 订桌后台：Google 表格 + Apps Script

网站的订桌表单把数据发到这里的 Apps Script，脚本写进 Google 表格，并发两封邮件：一封通知店里（回复地址是客人邮箱），一封自动回执给客人。表格里的「Foglalás」菜单可以给选中的那一行发确认或拒绝邮件。

## 一次性设置（约 15 分钟）

所有步骤都用**店里的 Google 账号** `artofsushi.szentistvan@gmail.com` 做。客人收到的邮件会从这个地址发出。

> 免费 Gmail 每天只能发约 100 封邮件。现在的做法（2026-11-23 起）：
> - 设置了 Brevo（下面「省邮件额度」）后，所有邮件先走 Brevo（免费每天 300 封），Brevo 出问题才用 Gmail。
> - 没有 Brevo 时：不再给店里发「新订单」通知邮件，客人回执只在 Gmail 还剩 15 封以上时发，留给确认邮件。
> - 额度用完时确认/拒绝：状态照样改，「Levél」格子显示 ⏳，额度恢复后每 10 分钟自动补发。菜单「📊 Levélkeret · 邮件额度」随时看剩余。

1. 在 Google Drive 新建一个表格，命名为 `Foglalások – Bazilika`。
2. 菜单 **扩展程序 → Apps Script**，打开脚本编辑器。
3. 删掉默认的 `Code.gs` 内容，把本文件夹里的 `Code.gs` 全部粘贴进去。
4. 左侧齿轮 **项目设置**：
   - 勾选「在编辑器中显示 appsscript.json」，把本文件夹的 `appsscript.json` 内容粘贴进去（时区 Europe/Budapest）。
   - 在「脚本属性」里添加：
     - `NOTIFY_EMAIL` = 接收订桌通知的邮箱，`artofsushi.szentistvan@gmail.com`
     - `TURNSTILE_SECRET` = Cloudflare Turnstile 的 Secret key（可以等 Cloudflare 开好再加）
5. 回到表格，刷新页面，顶部出现「Foglalás」菜单。点 **Foglalás → Első beállítás**，按提示授权。会自动：
   - 建好表头、状态下拉、颜色
   - 新建「Ma」（今天）和「Holnap」（明天）两个视图页
   - 设置每天 4:00 自动删除用餐日期超过 90 天的记录（GDPR）
6. 脚本编辑器右上角 **部署 → 新建部署 → 类型：Web 应用**
   - 执行身份：**我**
   - 有权访问的用户：**任何人**
   - 部署后复制「Web 应用 URL」（以 `/exec` 结尾）。
7. 把这个 URL 填进网站 `js/main.js` 顶部的 `CONFIG.FORM_ENDPOINT`，提交并推送。
8. 在网站上用自己的邮箱提交一次测试订桌，检查：表格多一行、店里收到通知、自己收到回执；再用菜单发一次确认邮件。

> 以后修改 `Code.gs` 后，要在 **部署 → 管理部署 → 编辑 → 版本：新版本** 重新部署，URL 不变。

## 日常使用

- 新订桌：状态「Új」，橙色。
- 选中那一行任意格子 → **Foglalás → ✓ Visszaigazolás küldése**：给客人发确认邮件，状态变「Visszaigazolva」。
- **✕ Elutasítás küldése**：发「没有空桌」的邮件，状态变「Elutasítva」。
- 用餐后可以手动把状态改成「Megjelent」（已到店）或「Nem jelent meg」（未到店）。
- 店里通知邮件里直接点「回复」就是回给客人。
- 客人在英文页面下单，所有邮件自动用英文。

## 第 1 行表头被改坏了怎么办

脚本按列的位置读写，所以每次写入前都会先检查第 1 行。表头不对时**只提醒，不重建表格，也不删除任何订单**：

- 有人改了第 1 行：马上弹窗，按 **Ctrl+Z** 撤销就好。没撤销的话，下次打开表格会再提示，店里邮箱每天最多收到一封提醒。
- 只是 1–3 个表头文字不对：新订单照常进表，先放在最下面，不排序。点 **Foglalás 订桌 → 设置/更新**，确认后脚本只改回这几个格子（改之前自动备份），再重新排好。
- 列被删掉或错位：新订单先放在「Várakozó 待并入」标签页。把列恢复好以后，会在 10 分钟内自动并回总表。
- 多插入的列会被自动移到最右边，内容保留。
- 有客人但日期是空的订单会保留，并提示是第几行（日期标签页里看不到这种订单）。

不要点版本记录里的「恢复此版本」，会丢掉之后进来的订单。

## 备份和找回

- 脚本每 10 分钟检查一次，表格有变化就存一份完整副本，放在店里 Google Drive 的另一个表格 **「Foglalások – biztonsági mentés 备份」**。这个文件只有店里账号能看，**不要共享、修改或删除**。
- 保留：最近 3 小时每份都留，48 小时内每小时一份，14 天内每天一份。已经过去的订单每晚也会从备份里删掉（和隐私条款一致）。
- 如果两次备份之间突然少了 5 个以上订单，或某一列有 3 个以上格子变空，店里邮箱会收到提醒。备份超过一天没成功也会提醒。
- **找回**：用店里账号点 **Foglalás 订桌 → 💾 从备份找回**，填一个出事之前的时间（例如 `12.23 13:00`）。先列出少了什么，确认后才补。只补少了的订单和空格子，不覆盖现有内容，不删除，也不给客人发邮件。
- **立即备份**：同一个菜单里的 **💾 立即备份**，会显示备份文件的链接。

## 字段

| 列 | 说明 |
|---|---|
| Beérkezett | 提交时间 |
| Dátum / Időpont / Létszám | 用餐日期、时间、人数 |
| Név / Telefon / Email | 客人信息 |
| Egyéb kérés | 客人备注 |
| Nyelv | 网站语言（HU / EN / DE / FR / IT / ES / PL / CS / KO），客人收到对应语言的邮件；店员手写的回复：匈牙利客人用匈牙利文，其他客人一律用英文 |
| Állapot | Új · Visszaigazolva · Elutasítva · Megjelent · Nem jelent meg |
| Kezelte | 谁发的确认 |
| Belső megjegyzés | 店内备注，客人看不到 |
| Azonosító | 订单编号 |

## 防垃圾

- 表单里有一个隐藏字段，机器人填了就直接丢弃。
- 设置了 `TURNSTILE_SECRET` 后，每个提交都必须通过 Cloudflare Turnstile 验证；同时要在 `js/main.js` 填 `CONFIG.TURNSTILE_SITEKEY`。两个要一起填，只填一个会导致订桌失败。

## 周五周六晚上时段

周五、周六 17:00 以后只能选 **17:00–19:00** 和 **19:00–21:00** 两个时段，白天和其他日子还是每半小时一个。表格里只写开始时间（17:00 / 19:00），客人邮件里写完整时段「17:00–19:00」。改时段在 `Code.gs` 顶部 `CFG.SLOTS`，网站在 `js/main.js` 的 `SLOTS`，两边要一起改。

## 省邮件额度：设置 Brevo（免费，每天 300 封）

1. 去 brevo.com 用店里的邮箱注册免费账号。
2. 右上角账号菜单 → **Senders, Domains & Dedicated IPs → Domains → Add a domain**，填 `artofsushibp.hu`。按提示把它给的几条 DNS 记录（brevo-code TXT、DKIM、DMARC）加到 Cloudflare → artofsushibp.hu → DNS，回 Brevo 点验证。
3. **Senders → Add a sender**：名字 `Art of Sushi Bazilika`，邮箱 `foglalas@artofsushibp.hu`。
4. **SMTP & API → API Keys → Generate a new API key**，复制。
5. Apps Script → 项目设置 → 脚本属性，添加：`BREVO_API_KEY` = 刚复制的 key，`BREVO_SENDER` = `foglalas@artofsushibp.hu`。
6. 在表格菜单点 **📊 Levélkeret**，能看到「Brevo: 300/300」就成功了。

客人回信仍然到店里的 Gmail（Reply-To），「Levél 客人邮件」列照常工作。Brevo 发出的邮件不会出现在 Gmail「已发送」里，要查记录去 Brevo → Transactional → Logs。

可选脚本属性 `NOTIFY_MAIL`：`on` = 总是给店里发新订单通知邮件，`off` = 从不发，不填 = 只有设置了 Brevo 才发。
