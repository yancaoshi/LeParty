# 图片素材的源文件

- `backgrounds.html`：三套主题的背景图（1920×1080），用代码绘制，改颜色或布局后重新导出：

  ```bash
  # macOS；把 newyear 换成 gala / starlight 导出其他几张
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=1920,1080 \
    --virtual-time-budget=4000 --screenshot=/tmp/bg.png "file://$PWD/tools/art/backgrounds.html#newyear"
  magick /tmp/bg.png -quality 86 client-shared/assets/bg-newyear.jpg
  ```

- `spin-icon.mjs`：由 App 图标生成旋转动图 `client-shared/assets/icons/icon-spin-512.webp`（大屏）和 `icon-spin-320.webp`（手机）。
