# 家庭记账 · 微信小程序 v0.1.1

这是原生微信小程序工程，使用 WXML、WXSS、JavaScript，没有 web-view，不需要 npm 构建。此版本仅连接在线服务，已移除演示入口、虚构账目与模拟识别逻辑。现有 HTML5 线上版本保持 v0.12.1，本次本地更新尚未发布服务器。

## 导入和上传

1. 解压 `family-ledger-miniprogram-v0.1.1.zip`，在微信开发者工具中导入 `family-ledger-miniprogram/` 文件夹。
2. 工程 AppID 已填写 `wxc03b03548b45ad81`，服务预置为 `https://mini-program.hzmsph.com`。无需在登录页填写服务地址。
3. 在小程序公众平台将上述 HTTPS 根域名加入 **request 合法域名**。保持工程 `urlCheck: true`，正式使用不依赖关闭域名校验。
4. 编译、真机预览后上传版本 v0.1.1。普通 ZIP 是源码更新包，需要开发者工具编译上传，不是微信后台直接发布包。
5. 完成服务类目、隐私保护指引等资料后再提交审核。此工具未代为完成真机验收、微信上传或审核发布。

## 微信绑定与自动登录

- 已绑定用户打开小程序后，自动获取新的 `wx.login` 凭证并向服务器登录，成功后进入账本，无需再次输入密码。
- 首次使用的微信不会自动创建空家庭。请用已有账本账号登录，勾选“同时绑定当前微信”；也可登录后到“我的 → 微信登录”输入账本密码并绑定。
- 一名系统用户在此 AppID 下只能绑定一个微信，一个微信只能绑定一个系统用户。发现已有其他绑定时拒绝覆盖，先在原账号解绑。
- 绑定必须同时验证账本会话、CSRF、账本密码和服务器向微信交换得到的身份。不会使用客户端自报的 OpenID 作为可信身份，也不将微信 session_key 返回前端。
- “我的”可解除绑定。需要账本密码，解绑会撤销该用户的现有登录会话；账目与家庭归属不改变。
- 主动退出登录后，本次运行中暂停自动登录，方便切换账号；可手动点击“微信快捷登录”。完全重新打开小程序后恢复自动登录。
- 服务未启用微信登录时保留密码登录，不显示不可用的快捷登录按钮。

## 服务器启用（仍需完成）

本地后端新增 `/api/wechat/status`、`/api/wechat/login`、`/api/wechat/bind`、`/api/wechat/unbind` 接口；当前服务器需部署本次后端代码后才能使用。数据库初始化会增量创建绑定表与短期凭证摘要表，不迁移或重建原账本。

将下列变量加入服务器既有私有服务环境文件，限制权限为 0600，再重启账本服务：

```ini
LEDGER_WECHAT_APPID=wxc03b03548b45ad81
LEDGER_WECHAT_APPSECRET=在服务器本地填写真实密钥
```

AppSecret 从该小程序开发设置获得，只写入服务器，不能发到聊天、放入小程序、ZIP 或 GitHub。`deploy/wechat-auth.env.example` 仅是无密钥示例，不是已完成配置。后端需能访问 `https://api.weixin.qq.com/sns/jscode2session`。成功配置后 `/api/wechat/status` 返回 `enabled: true`；真实绑定和手机重启自动登录仍需微信真机验收。

后端继续使用原数据库、家庭成员权限、Cookie/CSRF 与来源校验，绑定不会创建另一本真实账本。前端仅保存服务地址；账本、密码、会话和模型 Key 不在小程序持久存储。微信身份仅在服务器绑定表中用于登录，不包含在家庭账本导出中。若断网，无法提交在线记账；有未同步修改时先导出副本，再关闭进程。

## 功能与隐私

保留“账本、导入、我的”三个主菜单：年度账本、月份筛选、收入/支出、二级分类、15 张截图导入、模型提取、人工去重与批量确认、订单与支付核对、还款排除、同比环比、分类排序、Kimi 配置、成员权限与数据导出。

在微信隐私保护指引中如实声明：微信身份用于账号绑定及登录；账目和截图用于家庭共享记账；用户选取截图后经账本服务器交给其配置的模型服务识别。无需读取手机号、头像、昵称或通讯录。选图授权与模型发送确认继续保留。分享账本或文件必须由用户主动发起。

CSV/XLSX 解析、备份恢复、复杂退款/外币关联仍在网页端使用。当前使用原家庭账号体系，微信绑定是登录方式，不改变账本归属及权限。

## 验证

```sh
node backend/test_miniprogram.cjs
python3 backend/test_miniprogram.py
python3 backend/test_wechat_auth.py
node scripts/check-miniprogram.cjs
```

覆盖原生客户端对临时 SQLite 的真实 HTTP 登录、保存、冲突重试、成员隔离，以及微信绑定、重复绑定、凭证重放、解绑会话撤销和退出后暂停自动登录。微信身份交换采用测试替身，不访问真实微信账号，不等同于真实 AppSecret 和手机登录已验收。

本次也通过微信官方 wcc 的 9 个模板、wcsc 的 10 个样式逐文件编译；仍需开发者工具整包编译及真机预览。

参考：[微信小程序登录](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/login.html)、[code2Session](https://developers.weixin.qq.com/miniprogram/dev/api-backend/open-api/login/auth.code2Session.html)。
