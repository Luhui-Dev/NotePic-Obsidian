<img src="assets/brand/readme-light-480x160.png" alt="NotePic" width="360">

# Obsidian 插件：NotePic

[English](README.md) · **简体中文**

把笔记配图上传到阿里云 OSS，也可以清理整个 Obsidian 库里未被引用的图片。

[打开 Obsidian 社区插件页](https://community.obsidian.md/plugins/notepic-oss)

## NotePic 能做什么

| 你想做什么 | 从哪里开始 |
| --- | --- |
| 上传一篇笔记的配图，并更新笔记里的图片链接 | [当前笔记 → 上传](#oss-图床上传) |
| 找出并清理整个库里未被引用的本地图片 | [全部资产 → 未被引用](#清理全局图片资产) |

## 安装并打开 NotePic

1. 在 Obsidian 桌面版打开「设置 → 第三方插件 → 浏览」。
2. 打开 [NotePic 社区插件页](https://community.obsidian.md/plugins/notepic-oss)，点击「安装」，然后启用插件。
3. 点击左侧工具栏的 NotePic **n** 图标，打开图片管理面板。

## OSS 图床上传

如果你想把笔记分享出去或发布到博客，可以把配图上传到你的阿里云 OSS，让读者通过图片链接看到配图。开始前需要准备一个阿里云 OSS Bucket。

1. 打开「设置 → NotePic」，在「OSS 凭据」填写 Access Key ID、Access Key Secret、Endpoint 和 Bucket，然后在「连接测试」里点击「开始测试」。

   <a href="assets/screenshots/oss-settings.png"><img src="assets/screenshots/oss-settings.png" alt="OSS 四个必填字段和开始测试按钮，输入值已遮盖" width="427" height="320"></a>

2. 打开笔记，点击 NotePic 图标，在「当前笔记」里勾选图片，再点「上传」。

   <a href="assets/screenshots/current-note-upload.png"><img src="assets/screenshots/current-note-upload.png" alt="当前笔记面板中的已选图片和上传按钮" width="240" height="320"></a>

3. 上传后，NotePic 会将所选图片的引用更新为 OSS 链接。回到笔记确认图片能正常显示。只有勾选「同时删除本地文件」才会尝试清理本地原图。

## 清理全局图片资产

删掉笔记里的图片后，本地附件可能还在。这个功能可以查找整个库里的残留图片，无需开通 OSS。

1. 打开 NotePic，切到「全部资产 → 未被引用」。
2. 展开文件夹，打开图片确认内容。想查看哪些文件用到了某张图，可以切到「已被引用」检查引用来源。
3. 勾选要清理的图片，核对所选数量和体积，再点「删除」并确认。扫描只覆盖当前库，如果图片还在库外使用，请先核对再删除。

   <a href="assets/screenshots/vault-cleanup.png"><img src="assets/screenshots/vault-cleanup.png" alt="全部资产面板中的未被引用筛选和删除按钮" width="195" height="320"></a>

全库扫描会检查 Canvas 的文件节点、分组背景、文本卡片，以及 Bases 中明确写出的图片路径和链接。扫描不会执行公式，按每行属性动态生成的图片路径需在删除前手动核对。

## 保存外链图片

在「当前笔记」勾选一张外链图片，点击「下载」，再选择保存位置。笔记里的原图片链接会保留。

## 配置与排查

<details>
<summary>OSS 字段说明和连接排查</summary>

使用 OSS 上传模块时，打开 **设置 → NotePic**，填写以下字段：

| 字段                      | 必填 | 说明                                                       |
| ------------------------- | ---- | ---------------------------------------------------------- |
| Access Key ID             | 是   | 阿里云 RAM 子账号 AccessKey ID                             |
| Access Key Secret         | 是   | 阿里云 RAM 子账号 AccessKey Secret                         |
| Endpoint                  | 是   | 区域 Endpoint，例如 `https://oss-cn-hangzhou.aliyuncs.com` |
| Bucket                    | 是   | OSS Bucket 名称                                            |
| Prefix                    | 否   | Bucket 内对象前缀，例如 `markdown`                         |
| Custom domain / CDN       | 否   | 用于生成最终 URL 的自定义域名                              |
| Compress images           | 否   | 是否在上传前压缩图片                                       |
| 粘贴图片时自动上传 | 否 | 默认关闭。开启后，粘贴截图或图片文件时按压缩设置直接上传到 OSS，文中仅插入外链。上传失败也不会创建本地附件。 |
| Quality                   | 否   | JPEG / WebP 质量，范围 1-100，默认 85                      |
| Also upload remote images | 否   | 默认关闭，只处理 Vault 内本地图片                          |
| Upload concurrency        | 否   | 并发上传数，默认 3                                         |

连接测试会向 Bucket 上传、HEAD、删除一个 1 字节探针对象，用来验证凭据、权限和 CORS。

### Bucket CORS

插件运行在 Obsidian 的 Electron / WebView 环境中，浏览器端直传 OSS 需要配置 CORS。

在阿里云 OSS 控制台打开目标 Bucket 的 **安全设置 → 跨域设置**，添加规则：

| 项              | 值                                              |
| --------------- | ----------------------------------------------- |
| Allowed Origins | `app://obsidian.md`，开发或排障时也可临时用 `*` |
| Allowed Methods | `PUT, GET, HEAD, DELETE`                        |
| Allowed Headers | `*`                                             |
| Expose Headers  | `ETag`                                          |

如果连接测试提示跨域错误，优先检查 Origins 和 Methods。

</details>

<details>
<summary>OSS 访问密钥与权限</summary>

- 使用专属 RAM 子账号，不要使用阿里云主账号 AccessKey。
- 建议权限限制到目标 Bucket 的 `oss:PutObject`、`oss:GetObject`、`oss:HeadObject`、`oss:DeleteObject`。
- 插件配置会明文保存在 `<Vault>/.obsidian/plugins/notepic-oss/data.json`。
- 如果 Vault 是公开 Git 仓库，请把 `.obsidian/plugins/*/data.json` 加入 Vault 的 `.gitignore`。

</details>

如果你要批量上传多篇文章的配图，可以使用 [NotePic CLI](https://github.com/Luhui-Dev/NotePic-CLI)。

[MIT 许可证](LICENSE) · [LuhuiDev](https://luhuidev.com)
