# 知识库 PDF 在线阅读 - 上线准备清单

> 目标：让免费用户在小程序内用 web-view 在线阅读知识库 PDF（资料厚重感），付费用户额外可下载 PDF 文件。
>
> 现状：代码已开发完成（`pages/knowledge/pdf-reader` 页面 + 首页/列表页「在线阅读」入口）。**唯一阻塞项**是配置 pdf.js viewer 托管地址。按本文档操作 4 步即可上线。

## 整体链路

```
[小程序原生页]
  └─ pages/knowledge/pdf-reader (web-view)
        │
        │  src = https://{你的托管域名}/pdf-viewer/web/viewer.html?file={OSS_PDF_URL}
        ▼
  [H5: pdf.js viewer]  ←─ 部署在云开发静态网站托管（步骤1-2）
        │
        │  fetch PDF (跨域 range request)
        ▼
  [阿里云 OSS PDF]  ←─ 需配 CORS 允许托管域名（步骤3）
```

---

## 步骤1：开通云开发静态网站托管（你来操作）

### 为什么需要
小程序 `<web-view>` 不能直接渲染 PDF，必须加载一个网页版的 PDF 阅读器（pdf.js）。这个阅读器网页需要托管在 HTTPS 域名上，并在小程序后台登记。

### 操作步骤
1. 打开**微信开发者工具** → 进入本项目
2. 顶部工具栏点 **「云开发」** 按钮打开控制台
3. 左侧菜单选 **「静态网站托管」**（若未开通，按提示点「开通」）
4. 选择按量付费（免费额度：5GB 存储 + 5GB/月 CDN 流量，本项目流量完全够用）
5. 开通完成后，记录控制台显示的**默认域名**，形如：
   ```
   static-prod-0g0000xxxxxx.tcloudbaseapp.com
   ```
   👉 把这个域名记下来，步骤2 和步骤4 都要用

### 预计耗时
5 分钟

---

## 步骤2：上传 pdf.js 文件包到托管（你来操作）

### 为什么需要
pdf.js 是 Mozilla 开源的"网页版 PDF 阅读器"，包含 `viewer.html` + `pdf.js` + `pdf.worker.js` + 样式 + 图标等约 4MB 文件。必须放到步骤1 开通的托管根目录，浏览器才能加载到。

### 操作步骤
1. **下载 pdf.js 稳定版**（我推荐 v3.11.174，已验证兼容）：
   - 下载地址：https://mozilla.github.io/pdf.js/getting_started/#download
   - 选 **Stable** → **pdfjs-3.11.174-dist.zip**
   - 解压后得到一个 `build/` 文件夹 和一个 `web/` 文件夹

2. **结构整理**：把解压出的 `build/` 和 `web/` 整体放进一个 `pdf-viewer/` 文件夹，最终结构：
   ```
   pdf-viewer/
     ├── build/
     │   ├── pdf.js
     │   └── pdf.worker.js
     └── web/
         ├── viewer.html       ← 这是入口
         ├── viewer.js
         ├── viewer.css
         ├── images/           ← 工具栏图标
         └── locale/           ← 多语言
   ```

3. **上传到云开发静态网站托管**：
   - 回到云开发控制台 → 静态网站托管 → 文件管理
   - 点 **「上传文件夹」**，选刚才的 `pdf-viewer/` 整体上传
   - 上传完成后，根目录应能看到 `pdf-viewer/web/viewer.html`

4. **验证**：浏览器打开下面这个 URL（替换成你的域名）：
   ```
   https://{你的托管域名}/pdf-viewer/web/viewer.html
   ```
   应能看到 pdf.js 的空阅读器界面（无 PDF 时显示提示）。看到即成功。

### 预计耗时
10 分钟

---

## 步骤3：OSS 配置 CORS（你来操作）

### 为什么需要
pdf.js 在网页里跨域拉取阿里云 OSS 上的 PDF，OSS 必须声明允许你的托管域名访问，否则浏览器拦截。

### 操作步骤
1. 登录 **阿里云 OSS 控制台**：https://oss.console.aliyun.com/
2. 左侧 Bucket 列表 → 点 **`bucket-zmb`**
3. 左侧菜单选 **「权限管理」** → **「跨域设置」** → 点「创建规则」
4. 按下面填值（**关键：来源填步骤1 的托管域名**）：

   | 字段 | 填写值 |
   |------|--------|
   | **来源 AllowedOrigin** | `https://{你的托管域名}` （例：`https://static-prod-0g0000xxxxxx.tcloudbaseapp.com`） |
   | **允许 Methods** | `GET`, `HEAD` |
   | **允许 Headers** | `Range` |
   | **暴露 Headers** | `Content-Length`, `Content-Range` |
   | **缓存时间 Cache-Control** | `0`（默认即可） |

5. 保存

### 验证方法
配置后回到步骤2 的 viewer.html，在 URL 后加参数试读一个 PDF：
```
https://{你的托管域名}/pdf-viewer/web/viewer.html?file=https://bucket-zmb.oss-cn-hangzhou.aliyuncs.com/knowledge/%E8%A3%85%E6%98%8E%E7%9F%A5%E8%AF%86%E5%BA%93-17_%E6%96%BD%E5%B7%A5%E6%B5%81%E7%A8%8B%E4%B8%8E%E9%AA%8C%E6%94%B6%E6%A0%87%E5%87%86.pdf
```
应能渲染出「施工流程与验收标准」PDF 的第1页。看到即 CORS 成功。

### 预计耗时
3 分钟

---

## 步骤4：小程序后台业务域名登记（你来操作）

### 为什么需要
微信要求 `<web-view>` 加载的域名必须在小程序后台登记白名单，否则报错"不在业务域名白名单"。

### 操作步骤
1. 登录 **微信公众平台**：https://mp.weixin.qq.com/
2. 顶部菜单 **「设置」** → 左侧 **「开发设置」**
3. 找到 **「业务域名」** 一栏 → 点「修改」
4. 点 **「下载校验文件」**，会下载一个形如 `MP_verify_xxxxxxxx.txt` 的文件
5. 把这个校验文件上传到云开发静态网站托管的**根目录**（不是 pdf-viewer 子目录，是根目录）
6. 回到小程序后台，在「业务域名」输入框填：
   ```
   https://{你的托管域名}
   ```
   点「保存」。后台会去你域名根目录抓校验文件，匹配上即通过
7. 状态变为绿色 ✓ 即登记成功

### 预计耗时
5 分钟

---

## 步骤5：把托管域名回填到代码（你完成后告诉我，我来改）

完成步骤1-4 后，把你的最终托管域名告诉我（形如 `https://static-prod-0g0000xxxxxx.tcloudbaseapp.com`），我会更新 [pdf-reader.js](file:///workspace/miniprogram/pages/knowledge/pdf-reader.js#L9) 顶部的 `PDF_VIEWER_URL` 常量：

```javascript
// 当前占位（需替换）
var PDF_VIEWER_URL = 'https://static-prod-0g0000gxgxgxgxgx.tcloudbaseapp.com/pdf-viewer/web/viewer.html';

// 改为你的真实域名
var PDF_VIEWER_URL = 'https://{你的托管域名}/pdf-viewer/web/viewer.html';
```

改完即可预览验证。**未改这个常量前，点「在线阅读」会加载失败。**

---

## 完成后验证清单

完成步骤1-5 后，用微信开发者工具预览：

| 测试点 | 期望结果 |
|--------|---------|
| 首页章卡片右侧「在线阅读」按钮 | 显示带边框的小按钮 |
| 点首页「在线阅读」 | 跳转 pdf-reader 页，web-view 渲染 PDF 第1页 |
| pdf-reader 顶部原生栏 | 显示章名 + 「付费下载」按钮（未购用户） |
| pdf-reader 内 PDF 操作 | 可翻页、缩放、目录、文字选择 |
| 列表页章扉页底部「在线阅读整本 PDF ›」 | 蓝色按钮，点击同样跳转 |
| 未购用户点「付费下载」 | 弹出现有 download-panel 支付面板 |
| 已购用户点「下载PDF」 | 调云函数 → 下载文件 → 系统阅读器打开 PDF |

---

## 常见问题

**Q1：步骤2 上传后访问 viewer.html 报 404？**
A：检查上传后路径是否为 `pdf-viewer/web/viewer.html`，不是 `pdf-viewer/pdf-viewer/web/viewer.html`。云开发静态托管的根目录就是域名根。

**Q2：步骤3 配置 CORS 后仍读不出 PDF？**
A：浏览器 F12 看 Network 面板，看 OSS 请求的 Response Header 是否有 `Access-Control-Allow-Origin: https://{你的域名}`。若没有：
- 确认「来源」字段是 `https://` 开头
- 确认「允许 Headers」里有 `Range`（pdf.js 必须分块加载）
- OSS CORS 规则约 1-2 分钟生效，稍等再试

**Q3：步骤4 业务域名保存时报"校验失败"？**
A：校验文件必须放在域名**根目录**，能直接 `https://{你的域名}/MP_verify_xxx.txt` 访问到。云开发静态托管的根目录就是控制台「文件管理」的根层级（不要放在 pdf-viewer 子目录）。

**Q4：小程序内 web-view 仍报"不在业务域名白名单"？**
A：业务域名登记后需重启微信开发者工具，清缓存重试。生产环境需发布新版小程序后才对全部用户生效。

**Q5：免费用户能在线读全本 PDF，付费还有意义吗？**
A：这是方案A 的明确策略。付费价值在于：① 离线下载到本地永久持有 ② 转发给工长/家人 ③ 微信收藏长期查阅。在线阅读无法离线、无法转发。如果后续发现付费转化明显下降，可改方案B（免费预览前几页 + 付费读全本），需额外做 19 个预览版 PDF。
