<p align="center">
  <img src="assets/brand/icon-brand-128.png" width="84" height="84" alt="NotePic">
</p>
<h1 align="center">NotePic for Obsidian</h1>
<p align="center">
  写作时调整图片尺寸和对齐方式，保存外链图片，找出库里未被引用的附件。<br>
  将选中的图片上传到任意 S3 兼容存储，自动更新笔记中的链接。
</p>
<p align="center">
  <a href="https://community.obsidian.md/plugins/notepic-oss"><img src="https://img.shields.io/badge/Obsidian_Desktop-1.8.7%2B-7C3AED?logo=obsidian&amp;logoColor=white" alt="Obsidian 桌面版 1.8.7 及以上"></a>
  <a href="#存储配置"><img src="https://img.shields.io/badge/S3-SigV4-852435" alt="S3 签名版本 4"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-26734D" alt="MIT 许可证"></a>
</p>
<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>
<p align="center">
  <a href="https://community.obsidian.md/plugins/notepic-oss"><strong>在 Obsidian 中安装</strong></a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#上传图片">上传图片</a> ·
  <a href="#清理未引用图片">清理图片</a> ·
  <a href="#存储配置">存储配置</a> ·
  <a href="https://github.com/Luhui-Dev/NotePic-Obsidian/releases">版本下载</a>
</p>

<p align="center">
  <a href="assets/screenshots/current-note-upload.png"><img src="assets/screenshots/current-note-upload.png" alt="当前笔记中已勾选六张图片，红框标出上传按钮" width="240" height="320"></a>
  &nbsp;&nbsp;
  <a href="assets/screenshots/vault-cleanup.png"><img src="assets/screenshots/vault-cleanup.png" alt="全部资产按文件夹列出未被引用的图片及其大小" width="195" height="320"></a>
</p>
<p align="center">
  <strong>当前笔记</strong> · 选择图片上传或下载 &nbsp; &nbsp; <strong>全部资产</strong> · 按文件夹检查本地图片
</p>

**想保留原图？** 上传截图中勾选了「同时删除本地文件」。这个选项默认关闭，保留本地副本时请勿勾选。

## 快速开始

1. 在 Obsidian 桌面版 1.8.7 或更高版本中，打开「设置 → 第三方插件 → 浏览」。
2. 搜索 [NotePic](https://community.obsidian.md/plugins/notepic-oss)，点击「安装」，然后启用插件。
3. 打开一篇笔记，点击左侧功能区的 **n** 图标。也可以在命令面板搜索 **NotePic**。

第一次使用时，可以打开一篇已有配图的笔记，试试调整排版、保存副本或查看图片的引用来源。这些操作都无需配置云存储。

| 想做什么 | 从哪里开始 |
| --- | --- |
| [调整图片尺寸和对齐方式](#调整图片尺寸和对齐方式) | 实时预览 → 图片工具栏 |
| [保存外链图片](#下载图片) | 当前笔记 → 下载 |
| [上传选中的图片](#上传图片) | 当前笔记 → 上传 |
| [查找未使用的附件](#清理未引用图片) | 全部资产 → 未被引用 |

<details>
<summary>从 GitHub 手动安装</summary>

在[同一个发布版本](https://github.com/Luhui-Dev/NotePic-Obsidian/releases/latest)中下载 `main.js`、`manifest.json` 和 `styles.css`，将三个文件放入当前库的 `.obsidian/plugins/notepic-oss/` 目录。重新加载 Obsidian，在「第三方插件」中启用 **NotePic**。

</details>

## 调整图片尺寸和对齐方式

在「实时预览」模式下，将鼠标悬停在 Markdown 图片或 Obsidian 嵌入图片上。可以使用图片工具栏，也可以右键点击图片，打开 NotePic 菜单。

- 选择「**调整图片尺寸**」，每次可缩小或放大 10%。需要精确控制时，选择「自定义宽度」，输入像素值。
- 将图片单独放在一行后，点击「**调整对齐**」，即可选择左对齐、居中或右对齐。

例如，把宽度设为 480 像素后，`![[map.png]]` 会变成 `![[map.png|480]]`。原图文件和其他位置的引用都保持不变。

## 下载图片

在「当前笔记」中勾选一张或多张图片，点击「下载」，选择保存目录。NotePic 会保存副本，笔记里的链接保持不变。如果目标目录已有同名文件，副本会自动加上序号，例如 `map (1).png`。

## 上传图片

1. 在「设置 → NotePic」中[连接存储桶](#存储配置)。首次上传建议选一张方便核对的本地图片。
2. 打开笔记，切到「当前笔记 → 仅本地」，勾选图片。若要保留原图，请保持「同时删除本地文件」未勾选。面板会记住上次的选择。
3. 点击「上传」。上传成功后，NotePic 会**直接更新当前笔记**里的图片链接。失败的图片保留原链接。
4. 发布前，在未登录的浏览器中打开生成的链接，确认读者可以查看图片。

如果多篇笔记共用一张图片，建议保留本地文件。上传面板只检查当前笔记，可在「全部资产 → 已被引用」查看其他引用来源。

### 上传偏好

打开「设置 → NotePic → 图片上传」即可调整以下默认值。

| 设置 | 默认值 | 作用 |
| --- | --- | --- |
| 压缩图片 | 开启 | 上传前压缩 JPEG、WebP 和 PNG。 |
| 压缩质量 | 85 | 范围为 1–100。设为 100 时，PNG 使用无损编码。 |
| 并发数 | 3 | 控制同时上传的图片数量。 |
| 同时上传外链图片 | 关闭 | 将其他网站托管的图片也上传到自己的存储桶。 |
| 粘贴图片时自动上传 | 关闭 | 直接上传粘贴的截图或图片文件，笔记中只插入外链。上传失败也不会创建本地附件。 |

## 清理未引用图片

删除笔记里的图片链接后，附件可能仍留在库中。无需开通对象存储就能检查这些文件。

1. 打开「全部资产 → 未被引用」，展开文件夹查看图片及其大小。
2. 打开图片确认内容。需要查看某张图片被哪些文件使用时，切换到「已被引用」。
3. 勾选要移除的文件，核对数量和总体积，点击「删除」并确认。NotePic 会遵循 Obsidian 的文件删除设置。

**删除前请复核。** 扫描覆盖 Markdown 笔记、Canvas 白板的文件节点、分组背景和文本卡片，以及 Bases 数据库中的静态路径和链接。库外引用和由公式动态生成的路径需要手动检查。如果面板提示扫描不完整，也请先核对相关文件。

## 存储配置

新安装默认使用「S3 兼容存储」，通过 AWS Signature Version 4 签名。开始前请先创建存储桶。NotePic 会分别保存每个服务商的配置。

1. 打开「设置 → NotePic → 对象存储」，选择「服务商」，填写签名区域、桶名、Access Key ID 和 Access Key Secret。使用临时凭据时还需填写「会话令牌」。
2. 可按需填写对象前缀，例如 `notes`。Endpoint 用于签名请求。如果读者无法通过 API 地址查看图片，请在「图片公开访问地址」中填写存储桶的公开地址或 CDN 地址。
3. 在「连接测试」中点击「开始测试」。NotePic 会检查不存在的对象是否返回 404，再写入一个 1 字节的临时对象、读取元数据并尝试删除。测试只验证存储接口，图片公开访问权限需另行确认。

| 服务商 | 区域示例 | 配置要点 |
| --- | --- | --- |
| Amazon S3 | `us-east-1` | 根据区域自动生成接口地址，支持中国区域。 |
| 阿里云 OSS | `cn-hangzhou` | 使用 RAM 密钥和虚拟主机式寻址。需要在线预览时，请配置自定义域名或 CDN。[配置文档](https://help.aliyun.com/zh/oss/developer-reference/use-aws-sdks-to-access-oss) |
| 腾讯云 COS | `ap-guangzhou` | 桶名需包含 APPID 后缀。 |
| Cloudflare R2 | `auto` | 填写 `https://<account-id>.r2.cloudflarestorage.com` 和图片公开访问地址。 |
| 火山引擎 TOS | `cn-beijing` | 留空 Endpoint 即可使用区域默认地址。 |
| Backblaze B2 | `us-west-004` | 预设使用路径式寻址。 |
| 自定义 | 按服务商填写 | 填写 Endpoint，选择虚拟主机式或路径式寻址。使用 IP 地址时请选择路径式。 |

**请妥善保管密钥。** 插件设置会以明文保存在当前库的 `.obsidian/plugins/notepic-oss/data.json`。建议为目标桶创建专用密钥。若使用 Git 管理笔记库，请将此文件加入忽略列表。

<details>
<summary>连接错误、权限与跨域配置</summary>

| 现象 | 排查方法 |
| --- | --- |
| S3 检查对象时返回 `403` | 对象不存在时应返回 `404`。在 AWS 上，请检查对象的 `s3:GetObject`、`s3:PutObject` 权限和存储桶的 `s3:ListBucket` 权限。 |
| 测试后桶里仍有临时对象 | 检查临时对象的删除权限（AWS 为 `s3:DeleteObject`），手动移除残留的 `.notepic-probe-*` 对象。 |
| 浏览器提示跨域错误 | 检查存储桶 CORS 规则。允许来源为 `app://obsidian.md`，允许方法为 `PUT, GET, HEAD, DELETE`，允许请求头为 `*`，暴露响应头为 `ETag`。 |
| 连接测试成功，读者却看不到图片 | 核对图片公开访问地址、CDN 路径和生成链接的读取权限。 |

</details>

<details>
<summary>兼容已有的阿里云 OSS 原生接口配置</summary>

旧配置升级后继续使用「阿里云 OSS（原生接口）」。该模式需要填写 Access Key ID、Access Key Secret、Bucket 和区域 Endpoint，例如 `https://oss-cn-hangzhou.aliyuncs.com`。Prefix 和「自定义域名 / CDN」为可选项。

建议使用专用 RAM 子账号，仅授予目标桶所需的对象读取、元数据查询、上传和临时对象删除权限。新接入时请选择「S3 兼容存储 → 阿里云 OSS」。

</details>

---

需要批量发布 Markdown、MDX 或 HTML 文章时，可以使用 [NotePic CLI](https://github.com/Luhui-Dev/NotePic-CLI)。

[MIT 许可证](LICENSE) · [Luhui Dev](https://luhuidev.com) · [反馈问题](https://github.com/Luhui-Dev/NotePic-Obsidian/issues)
