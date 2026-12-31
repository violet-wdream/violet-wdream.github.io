# Cloudflare Brotli for Live2D and Spine

Keep the original model files in R2. Cloudflare compresses matching responses on the way to the browser. The player keeps its current URLs and receives the decoded bytes. No local encoder, extra R2 objects or site rebuild is needed. The gallery still shows the original resource size.

## Configure the rule

1. Select the `wdream.site` zone in Cloudflare. Check that `cdn.wdream.site` is proxied through Cloudflare.
2. Go to **Rules → Overview → Create rule → Compression Rule**. Name the rule `Brotli for Live2D and Spine model data`.
3. Select **Custom filter expression → Edit expression** and paste the following filter.

```text
(http.host eq "cdn.wdream.site" and http.request.method in {"GET" "HEAD"} and (
  (starts_with(http.request.uri.path, "/assets/l2d/") and http.request.uri.path.extension in {"moc3" "moc" "mtn"})
  or
  (starts_with(http.request.uri.path, "/assets/spine/") and http.request.uri.path.extension in {"skel" "atlas"})
))
```

4. Under **Compression options**, select **Custom** and keep **Brotli** as the sole algorithm. Clients without Brotli support will receive the uncompressed response. Leave the objects' `Content-Encoding` metadata unchanged.
5. Place the rule after any broader compression rules that match the same files, then choose **Deploy**. The last matching rule takes precedence. Disable this rule to roll back.

[The JSON version](../scripts/cloudflare/model-brotli.json) represents one rule in the zone's `http_response_compression` phase. Preserve any other rules. Committing the JSON does not change Cloudflare settings.

## Serve textures as WebP

In **Images → Transformations → Automation**, use an [image flow](https://developers.cloudflare.com/images/optimization/transformations/flows/) for PNG files under `/assets/l2d/*` and `/assets/spine/*`. Set WebP quality to 90 and leave width and height unset. Keep the original PNG paths in the model manifests and atlases.

For those PNG paths on `cdn.wdream.site`, set the response header `Access-Control-Allow-Origin` to `https://wdream.site` so WebGL can use the transformed images. Verify that the gallery requests each texture once as an image and receives `image/webp` in a WebP-capable browser. Pixi's bitmap fetch sends `Accept: */*`, which can return the original PNG. The Live2D player and preload hints both use native image requests.

## Verify on the CDN

Use full GET requests against the CDN in PowerShell. The development proxy may decode upstream data before returning it to the browser.

```powershell
$urls = @(
  'https://cdn.wdream.site/assets/l2d/Azurlane/aersasi_3/aersasi_3.moc3'
  'https://cdn.wdream.site/assets/l2d/GirlsFrontline/HK416-1-normal/model.moc'
  'https://cdn.wdream.site/assets/l2d/GirlsFrontline/HK416-1-normal/motions/daiji_idle_01.mtn'
  'https://cdn.wdream.site/assets/spine/wisdel/dyn_illust_char_1035_wisdel.skel'
  'https://cdn.wdream.site/assets/spine/wisdel/dyn_illust_char_1035_wisdel.atlas'
)
foreach ($url in $urls) {
  curl.exe -sS -D - -o NUL -w 'br %{size_download} bytes\n' -H 'Accept-Encoding: br' $url
  curl.exe -sS -D - -o NUL -w 'identity %{size_download} bytes\n' -H 'Accept-Encoding: identity' $url
}
```

Expect HTTP 200 for both requests. Check for `Content-Encoding: br` and a smaller downloaded byte count on the first response. The second should have no content encoding. Cloudflare may omit `Content-Length` and chooses the compression level. If compression is missing, check rule order, hostname, response status and any `Cache-Control: no-transform` on the R2 object.

See [dashboard setup](https://developers.cloudflare.com/rules/compression-rules/create-dashboard/), [Brotli-only example](https://developers.cloudflare.com/rules/compression-rules/examples/only-brotli-url-path/), [rule precedence and exceptions](https://developers.cloudflare.com/rules/compression-rules/) and [response headers](https://developers.cloudflare.com/speed/optimization/content/compression/).
