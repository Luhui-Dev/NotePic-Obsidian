<img src="assets/brand/readme-light-480x160.png" alt="NotePic" width="360">

# NotePic for Obsidian

**English** · [简体中文](README.zh-CN.md)

Upload pictures from your notes to Aliyun OSS or S3-compatible storage, and clean up unused images across your Obsidian vault.

[Open the Obsidian plugin listing](https://community.obsidian.md/plugins/notepic-oss)

## What you can do

| I want to… | Open |
| --- | --- |
| Upload a note’s pictures and update its image links | [Current note → Upload](#upload-images-to-oss) |
| Find and remove unused local images across my vault | [All assets → Unreferenced](#clean-up-unused-images) |

## Install and open NotePic

1. In Obsidian desktop, open **Settings → Community plugins → Browse**.
2. Find [NotePic in the community directory](https://community.obsidian.md/plugins/notepic-oss), then select **Install** and **Enable**.
3. Click the NotePic **n** icon in the left ribbon to open the image manager.

## Upload images to OSS

Use this when you want your note’s images to load after you share the note or publish it to a blog. Create a bucket with your storage provider first.

1. Open **Settings → NotePic**. Under **Object storage**, select **S3-compatible storage** or **Alibaba Cloud OSS (native API)** and enter the connection settings. Under **Connection test**, click **Run test**.

2. Open the note and click the NotePic icon. In **Current note**, select the images you want to upload, then click **Upload**.

   <a href="assets/screenshots/current-note-upload-en.png"><img src="assets/screenshots/current-note-upload-en.png" alt="Current note panel with images selected and the Upload button highlighted" width="301" height="320"></a>

3. After the upload, NotePic replaces the selected image links with the generated image URLs. Reopen the note and check that the images load. Local copies are kept unless you select **Also delete local files**.

## Clean up unused images

Use this to find leftover images across your vault. This workflow works without cloud storage.

1. Open NotePic and choose **All assets → Unreferenced**.
2. Expand a folder and open images to check what they are. Switch to **Referenced** if you want to inspect which files use an image.
3. Select the images you want to remove. Check the selected count and size, then click **Delete** and confirm. Review files used outside the vault before deleting them, since the scan only sees references inside it.

   <a href="assets/screenshots/vault-cleanup-en.png"><img src="assets/screenshots/vault-cleanup-en.png" alt="All assets panel with the Unreferenced filter and Delete button highlighted" width="207" height="320"></a>

The vault scan includes Canvas file nodes, group backgrounds and text cards, plus static image paths and links in Bases. It does not evaluate formulas that compute paths from row properties. Check those images manually before deleting them.

## Save a copy of a linked image

In **Current note**, select a linked image, click **Download**, and choose where to save it. The image link in the note stays as it is.

## Setup help

### S3-compatible storage

New installations default to S3-compatible storage. Existing Alibaba Cloud OSS configurations continue to use the native API unless you switch the storage type.

Select a preset for Amazon S3, Alibaba Cloud OSS, Tencent Cloud COS, Cloudflare R2, Volcengine TOS, or Backblaze B2. Use **Custom** to enter your own Endpoint, signing Region, bucket, credentials, and addressing style. Add a session token for temporary credentials. Each provider has its own saved settings.

For the **Alibaba Cloud OSS** preset, enter your bucket's region (for example, `cn-hangzhou`) and RAM access keys. NotePic derives the S3-compatible Endpoint and uses virtual-hosted addressing. Use a custom domain or CDN address for inline image previews. [Alibaba Cloud setup guide](https://help.aliyun.com/en/oss/developer-reference/use-aws-sdks-to-access-oss)

The API Endpoint handles signed uploads. Set **Public image base URL** to the bucket's public or CDN address when the upload endpoint cannot serve public images. Cloudflare R2 requires this field. Test a generated URL in a signed-out browser before publishing the note.

On AWS S3, grant `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` for the relevant objects and `s3:ListBucket` on the bucket. The plugin needs a 404 when it checks for a missing object.

<details>
<summary>Alibaba Cloud OSS settings and connection troubleshooting</summary>

To use OSS image hosting, open **Settings → NotePic** and fill in the following fields.

| Setting | Required | Description |
| --- | --- | --- |
| Access Key ID | Yes | Aliyun RAM user access key ID |
| Access Key Secret | Yes | Aliyun RAM user access key secret |
| Endpoint | Yes | Regional endpoint, such as `https://oss-cn-hangzhou.aliyuncs.com` |
| Bucket | Yes | Aliyun OSS bucket name |
| Prefix | No | Prefix for object keys, such as `markdown` |
| Custom domain / CDN | No | Domain used to generate the final image URLs |
| Compress images | No | Compress images before uploading |
| Upload images on paste | No | Off by default. Paste screenshots or image files to upload directly to OSS using the compression settings. Only remote links are inserted. Failed uploads create no local attachments. |
| Quality | No | JPEG and WebP quality from 1 to 100, with a default of 85 |
| Also upload remote images | No | Off by default, so uploads only include images in your vault |
| Upload concurrency | No | Number of parallel uploads, with a default of 3 |

The connection test uses PUT, HEAD, and DELETE on a one-byte object to check credentials, permissions, and bucket CORS.

### Bucket CORS

NotePic uploads directly to OSS from Obsidian, so the bucket needs a CORS rule. In the Aliyun OSS console, open **Security → Cross-Origin Resource Sharing (CORS)** for the target bucket and add these settings.

| Setting | Value |
| --- | --- |
| Allowed Origins | `app://obsidian.md` |
| Allowed Methods | `PUT, GET, HEAD, DELETE` |
| Allowed Headers | `*` |
| Expose Headers | `ETag` |

If the connection test reports a CORS error, check the allowed origins and methods first. During development or troubleshooting, you can temporarily allow `*` as the origin.

</details>

<details>
<summary>Manual installation</summary>

Download `main.js`, `manifest.json`, and `styles.css` from [GitHub Releases](https://github.com/Luhui-Dev/NotePic-Obsidian/releases). Put them in the vault’s `.obsidian/plugins/notepic-oss/` folder, then enable NotePic under **Community plugins**.

</details>

<details>
<summary>OSS access keys and permissions</summary>

- Use a dedicated RAM user instead of the main Aliyun account access keys.
- Limit permissions to `oss:PutObject`, `oss:GetObject`, `oss:HeadObject`, and `oss:DeleteObject` for the target bucket.
- Plugin configuration is stored in plaintext at `<your vault>/.obsidian/plugins/notepic-oss/data.json`.
- If your vault is in a public Git repository, add `.obsidian/plugins/*/data.json` to its `.gitignore`.

</details>

For batch uploads from multiple articles, use [NotePic CLI](https://github.com/Luhui-Dev/NotePic-CLI).

[MIT License](LICENSE) · [LuhuiDev](https://luhuidev.com)
