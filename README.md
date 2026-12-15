<p align="center">
  <img src="assets/brand/icon-brand-128.png" width="84" height="84" alt="NotePic">
</p>
<h1 align="center">NotePic for Obsidian</h1>
<p align="center">
  Resize images as you write, save linked images, and find unused attachments across your vault.<br>
  Upload selected images to any S3-compatible storage service and update the links in your note.
</p>
<p align="center">
  <a href="https://community.obsidian.md/plugins/notepic-oss"><img src="https://img.shields.io/badge/Obsidian_Desktop-1.8.7%2B-7C3AED?logo=obsidian&amp;logoColor=white" alt="Obsidian Desktop 1.8.7+"></a>
  <a href="#storage"><img src="https://img.shields.io/badge/S3-SigV4-852435" alt="S3 Signature Version 4"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-26734D" alt="MIT license"></a>
</p>
<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>
<p align="center">
  <a href="https://community.obsidian.md/plugins/notepic-oss"><strong>Install in Obsidian</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#upload-images">Upload</a> ·
  <a href="#clean-up-unused-images">Cleanup</a> ·
  <a href="#storage">Storage</a> ·
  <a href="https://github.com/Luhui-Dev/NotePic-Obsidian/releases">Releases</a>
</p>

<p align="center">
  <a href="assets/screenshots/current-note-upload-en.png"><img src="assets/screenshots/current-note-upload-en.png" alt="Current note with six selected images and the Upload button highlighted" width="301" height="320"></a>
  &nbsp;&nbsp;
  <a href="assets/screenshots/vault-cleanup-en.png"><img src="assets/screenshots/vault-cleanup-en.png" alt="All assets showing unreferenced images grouped by folder and file size" width="207" height="320"></a>
</p>
<p align="center">
  <strong>Current note</strong> · Select images to upload or download &nbsp; &nbsp; <strong>All assets</strong> · Review local files by folder
</p>

**Keep your originals.** The upload screenshot shows **Also delete local files** selected. This option is off by default. Leave it unchecked to keep your local copies.

## Quick start

1. In Obsidian desktop 1.8.7 or later, open **Settings → Community plugins → Browse**.
2. Search for [NotePic](https://community.obsidian.md/plugins/notepic-oss), click **Install**, then **Enable**.
3. Open a note and click the **n** icon in the left ribbon. You can also search for **NotePic** in the command palette.

Start with a note that already contains an image. You can adjust its layout, save a copy, or check which notes use it without configuring cloud storage.

| Task | Where to start |
| --- | --- |
| [Resize or align an image](#resize-and-align-images) | Live Preview → image toolbar |
| [Save a linked image](#download-images) | Current note → Download |
| [Publish selected images](#upload-images) | Current note → Upload |
| [Find unused attachments](#clean-up-unused-images) | All assets → Unreferenced |

<details>
<summary>Install manually from a GitHub release</summary>

Download `main.js`, `manifest.json`, and `styles.css` from the [same release](https://github.com/Luhui-Dev/NotePic-Obsidian/releases/latest). Put all three files in `.obsidian/plugins/notepic-oss/` inside your vault. Reload Obsidian and enable **NotePic** under **Community plugins**.

</details>

## Resize and align images

In **Live Preview**, hover over a Markdown image or an Obsidian image embed. Use the image toolbar or right-click the image to open the NotePic controls.

- **Resize image** adjusts the displayed width in 10% steps. Choose **Set image width** to enter an exact pixel value.
- **Align image** places a standalone image on the left, in the center, or on the right. Put the image on a line of its own to see this option.

For example, setting a width of 480 pixels changes `![[map.png]]` to `![[map.png|480]]`. The original file and other uses of the image stay unchanged.

## Download images

In **Current note**, select one or more images, click **Download**, and choose a destination folder. NotePic saves copies and keeps the links in your note intact. If a filename already exists, the copy gets a numbered suffix such as `map (1).png`.

## Upload images

1. [Connect a bucket](#storage) under **Settings → NotePic**. For a first upload, choose one local image you can check easily.
2. Open the note, choose **Current note → Local only**, and select the image. Leave **Also delete local files** unchecked to keep the original. The panel remembers your choice.
3. Click **Upload**. NotePic updates successful links **in the current note**. Failed references keep their original links.
4. Before publishing, open a generated URL in a signed-out browser to check that readers can see the image.

If other notes share an attachment, keep the local file. The upload panel checks the current note. Use **All assets → Referenced** to see where else the image appears.

### Upload preferences

Open **Settings → NotePic → Image uploads** to change these defaults.

| Setting | Default | Effect |
| --- | --- | --- |
| Compress images | On | Compress JPEG, WebP, and PNG before upload. |
| Compression quality | 85 | Choose 1–100. At 100, PNG encoding is lossless. |
| Upload concurrency | 3 | Set how many images upload in parallel. |
| Also upload remote images | Off | Copy externally hosted images into your bucket. |
| Upload images on paste | Off | Upload pasted screenshots and image files directly. Only the remote link is inserted. Failed uploads leave no local attachment. |

## Clean up unused images

Removing an image link can leave the attachment in your vault. You can review these files without connecting a storage account.

1. Open **All assets → Unreferenced**. Expand a folder to see the images and their sizes.
2. Open an image to inspect it. Switch to **Referenced** to see the files that use an image.
3. Select the files to remove, review the count and total size, then click **Delete** and confirm. NotePic follows your Obsidian file deletion setting.

**Review before deleting.** The scan covers Markdown notes, Canvas file nodes, group backgrounds and text cards, and static paths and links in Bases. It cannot see uses outside the vault or evaluate formulas that build paths from row properties. Check those cases and any incomplete scan warnings manually.

## Storage

New installations use **S3-compatible storage** with AWS Signature Version 4. Create a bucket first. NotePic saves a separate profile for each provider.

1. Go to **Settings → NotePic → Object storage**. Choose a **Provider**, then enter the signing region, bucket, access key ID, and secret. Add a **Session token** for temporary credentials.
2. Optionally set a **Prefix** such as `notes`. The **Endpoint** handles signed requests. Set **Public image base URL** to your bucket’s public or CDN address if readers cannot use the API address.
3. Under **Connection test**, click **Run test**. NotePic checks for a missing key, writes a one-byte object, reads its metadata, and attempts to delete it. This test does not verify public access.

| Provider | Example region | Setup notes |
| --- | --- | --- |
| Amazon S3 | `us-east-1` | The region determines the endpoint, including in China regions. |
| Alibaba Cloud OSS | `cn-hangzhou` | Use RAM credentials and virtual-hosted addressing. Set a custom domain or CDN for inline previews. [Setup guide](https://help.aliyun.com/en/oss/developer-reference/use-aws-sdks-to-access-oss) |
| Tencent Cloud COS | `ap-guangzhou` | Include the APPID suffix in the bucket name. |
| Cloudflare R2 | `auto` | Enter `https://<account-id>.r2.cloudflarestorage.com` and a public image base URL. |
| Volcengine TOS | `cn-beijing` | Leave the endpoint blank to use the regional endpoint. |
| Backblaze B2 | `us-west-004` | The preset uses path-style addressing. |
| Custom | Provider region | Enter the endpoint and choose virtual-hosted or path-style addressing. IP endpoints require path style. |

**Protect your credentials.** NotePic stores settings in plain text in `.obsidian/plugins/notepic-oss/data.json` inside your vault. Use a dedicated key scoped to the target bucket. If you track your vault in Git, exclude this file from commits.

<details>
<summary>Connection errors, permissions, and CORS</summary>

| Symptom | What to check |
| --- | --- |
| S3 returns `403` when checking an object | NotePic expects `404` for missing keys. On AWS, check `s3:GetObject` and `s3:PutObject` on objects and `s3:ListBucket` on the bucket. |
| Test object remains in the bucket | Check delete access for the probe (`s3:DeleteObject` on AWS) and remove the leftover `.notepic-probe-*` object. |
| Browser reports a CORS error | Check the bucket rule for origin `app://obsidian.md`, methods `PUT, GET, HEAD, DELETE`, allowed headers `*`, and exposed header `ETag`. |
| Test passes but readers cannot see images | Check the public image base URL, CDN path, and read access for the generated URL. |

</details>

<details>
<summary>Existing configurations using the native Alibaba Cloud OSS API</summary>

Existing profiles keep using **Alibaba Cloud OSS (native API)** after an upgrade. For that storage type, enter **Access Key ID**, **Access Key Secret**, **Bucket**, and a regional **Endpoint** such as `https://oss-cn-hangzhou.aliyuncs.com`. **Prefix** and **Custom domain / CDN** are optional.

Use a dedicated RAM user with object read, metadata, upload, and probe deletion permissions for the target bucket. For new configurations, choose **S3-compatible storage → Alibaba Cloud OSS**.

</details>

---

For batch publishing from Markdown, MDX, or HTML files, see [NotePic CLI](https://github.com/Luhui-Dev/NotePic-CLI).

[MIT License](LICENSE) · [Luhui Dev](https://luhuidev.com) · [Report an issue](https://github.com/Luhui-Dev/NotePic-Obsidian/issues)
