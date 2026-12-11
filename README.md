# 家庭记账

面向手机使用的家庭共享账本。当前线上发布版本：**v0.12.2**。

支持多成员账本、支出与收入记录、最多 15 张支付/订单截图导入、多模态模型识别、疑似重复人工核对、订单与支付关联、二级分类、月度统计、年度账本及同期分析。模型接口与密钥在应用中配置，密钥仅保存在服务端。

## 微信小程序本地工程

原生工程当前 **v0.1.9（导入排版、统计分析与分类图标）**；2026-12-11 已通过 WorkBuddy 应用卡更新，发布状态由“发布中”变为“已发布”；正式版仍未发布。“我的 → 关于”介绍用途、功能、数据处理方式和当前版本。保留仅相册导入及用户已保存的相册、剪切板两项隐私声明。手机选图、启动和样式仍需真机验收。见[工程说明](miniprogram/README.md)及[本次更新说明](小程序工程-v0.1.8说明.md)。网页与后端线上版本为 v0.12.2。

## 本地启动

需要 Python 3.9 或更新版本；前后端运行不需要安装第三方包。

```sh
LEDGER_ORIGIN=http://localhost:8080 python3 backend/server.py
```

打开 `http://localhost:8080/mobile.html`，注册本地测试家庭。默认 SQLite 数据保存在 `backend/data/`，可通过 `LEDGER_DB` 指定其他位置。不要将真实账本或模型 Key 提交到 Git。

## 验证

前端测试需要 Node.js 22 或更新版本。

```sh
for file in backend/test_*.cjs; do node "$file" || exit; done
python3 backend/test_store.py
python3 backend/test_vision.py
python3 backend/test_orders.py
python3 backend/test_retention.py
python3 backend/test_domain_https.py
python3 backend/test_server.py
python3 backend/test_miniprogram.py
```

测试使用临时数据，覆盖导入、重复确认、共享权限、订单关联、年度计算、备份保留和服务端接口。GitHub Actions 会在提交及合并请求时运行检查。

## 文件说明

| 路径 | 用途 |
|---|---|
| `mobile.html` / `index.html` | 手机应用入口 |
| `app.js` / `features.js` / `mobile.js` / `phone-ui.js` | 页面与交互 |
| `ledger.js` / `adapters.js` / `reconcile.js` | 导入、分类及核对 |
| `orders.js` / `annual.js` | 订单关联及年度分析 |
| `sync.js` | 登录、家庭共享与同步 |
| `backend/` | SQLite、权限、识别服务及测试 |
| `deploy/` | 安装、发布、备份和保留清理脚本 |
| `versions/` | 历史发布快照 |
| `版本记录.md` | 功能版本记录 |

## 版本与发布

- `main` 管理当前开发代码，每次修改提交说明。
- 每次线上发布后，必须同步更新 GitHub 的代码、版本说明、必要快照及对应版本标签，并核对远程提交和自动测试结果。发布同步规则见 [AGENTS.md](AGENTS.md)。
- 功能版本记录见[版本记录](版本记录.md)，当前版本说明见[v0.12.2 功能说明](v0.12.2功能说明.md)。
- 历史网页版本保留在 `versions/`；发布后保持快照不变。
- 线上部署独立执行，不会因推送 GitHub 自动更新服务器。
- `deploy/install.py` 用于首次安装，`deploy/update.py` 用于已有服务器更新。部署前检查脚本中的版本和环境配置；更新先备份数据库，健康检查失败会切回原程序版本。
- 服务器程序版本、上传包与数据库快照分别只保留最近三份，实时账本数据库独立保存。发布时及每日备份完成后自动执行保留检查与清理。

## 域名 HTTPS 证书部署

`deploy/configure_domain_https.py` 可在现有服务器安装腾讯云下载的 Nginx 证书包。它会检查压缩包校验和、证书域名、有效期及私钥匹配，并备份原配置；Nginx 检查失败时恢复配置。私钥目录权限为 0700，文件为 0600。

默认仅安装域名证书，保留原 IP 入口及登录来源。只有域名从独立公网网络验收通过后，才使用 `--make-canonical` 切换登录来源并将旧 IP 重定向至域名。公网连接异常时，应保留原入口，避免影响现有账本。

```sh
python3.9 configure_domain_https.py --package /root/private-certificate.zip --domain ledger.example.com --sha256 <证书包校验和>
```

2026-12-08 已启用新入口 [家庭记账](https://mini-program.hzmsph.com/mobile.html)，公网 HTTPS 证书验证、登录页、数据库健康检查与未登录访问保护均已通过；旧 IP 入口重定向至新域名。网页应用版本保持 v0.12.1，原账号及账本沿用，新域名首次访问需要重新登录。

新证书有效期至北京时间 2027-03-08 07:59:59。腾讯云免费证书单张有效期 90 天，安装脚本不包含自动重签或付费续费功能；现有 IP 证书续签任务保持原配置。旧域名已停止提供应用并取消其自动续签；旧腾讯云证书已通过域名验证并提交 CA，控制台当前显示“吊销中”，提示 24 小时内完成，尚不能视为已吊销。

公网 HTTP 与旧 IP 入口均已复查能正确跳转至新 HTTPS 域名。排查过程中曾短暂出现平台备案提示页，最终连续复查已恢复跳转；本次未办理或变更网站备案，证书申请成功不代表已完成网站备案。

## 隐私

此仓库公开保存项目代码。真实账本和凭据应独立保管；Git 忽略数据库、账本备份、密钥、环境文件、部署记录、生成压缩包及缓存。代码中的测试密码和 `test-secret` 仅用于临时测试，不是线上凭据。

图标使用本地精选 Lucide SVG，来源与许可见 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。

## 微信登录后端配置

v0.12.2 已部署微信绑定与自动登录接口；服务器私有密钥已配置，公网状态接口返回 `enabled: true`，账本健康检查通过。真实微信绑定和自动登录仍待手机验收。以后需要更新密钥时，在服务器终端运行 `python3.9 /opt/family-ledger/configure_wechat.py`，由管理员隐藏输入 AppSecret 两次。脚本保留既有环境变量，配置失败恢复原文件。私有配置与密钥不提交 Git；状态接口只返回 `enabled`，为 true 只表示已配置，仍需真机登录验证。

## 小程序 v0.1.8

“我的”新增“关于”，介绍家庭共享记账、截图识别与核对、收支统计、数据处理方式，并从应用配置显示当前版本。详细说明见[小程序 v0.1.8](小程序工程-v0.1.8说明.md)。当前已更新体验版，正式版未发布，手机样式待真机验收。

## 小程序 v0.1.9

导入选图按钮将已选、剩余张数独立为第二行；流水页移除筛选，统一在“统计分析”按年份、月份、成员、收支与渠道筛选，并查看历史流水。分类图标优先匹配二级分类，分类管理子类同步显示图标。详见[更新说明](小程序工程-v0.1.9说明.md)。本地检查通过，已通过 WorkBuddy 更新 v0.1.9 体验版并确认“已发布”。
