# Kimi 分类图标素材

矢量图形来自用户提供并指定采用的 Kimi 方案。这里只保存图形路径、通用语义标签、配色及图片构建组合，不保存真实家庭分类清单或登录信息。

- `kimi-category-vectors.json`：73个矢量图形和两种样式的基础信息。
- `kimi-asset-variants.json`：需要构建的图形与配色组合。
- `../miniprogram/assets/category-kimi/`：可直接随小程序发布的96px透明PNG，包含线性与面性。
- `../scripts/build-kimi-icons.py`：从以上两个数据文件重新构建图片及运行时清单，需要开发环境安装 `svglib`、`reportlab`、`PyMuPDF`。仅素材构建使用这些工具，小程序和服务器无需安装。

运行 `python3 scripts/build-kimi-icons.py` 构建；运行 `node backend/test_miniprogram_icon_schemes.cjs` 验证切换、偏好保留与资源完整性。新增手动选图使用同一语义图形库；没有特定配色图片的组合使用中性绿色图片和所属分类的浅色底。
