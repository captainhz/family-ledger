"""WeChat identity exchange. AppSecret and session_key never reach the client."""
import json
import os
import re
import urllib.parse
import urllib.request


class WeChatError(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message


def configuration():
    appid = os.environ.get('LEDGER_WECHAT_APPID', '')
    secret = os.environ.get('LEDGER_WECHAT_APPSECRET', '')
    return appid, secret


def enabled():
    appid, secret = configuration()
    return bool(re.fullmatch(r'wx[0-9a-f]{16}', appid) and secret)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def exchange(code):
    if not isinstance(code, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,256}', code):
        raise WeChatError(400, '微信登录凭证无效，请重试')
    if not enabled():
        raise WeChatError(503, '微信登录尚未启用，请先使用账本账号登录')
    appid, secret = configuration()
    query = urllib.parse.urlencode(dict(appid=appid, secret=secret, js_code=code, grant_type='authorization_code'))
    try:
        opener = urllib.request.build_opener(NoRedirect())
        with opener.open('https://api.weixin.qq.com/sns/jscode2session?' + query, timeout=8) as response:
            raw = response.read(16385)
            if len(raw) > 16384:
                raise ValueError('Oversized response')
            result = json.loads(raw)
    except Exception:
        raise WeChatError(502, '微信登录服务暂不可用，请稍后重试') from None
    if not isinstance(result, dict):
        raise WeChatError(502, '微信登录服务返回异常')
    if result.get('errcode'):
        if result['errcode'] in (40029, 40163):
            raise WeChatError(401, '微信凭证已失效，请重新登录')
        raise WeChatError(502, '微信登录验证失败，请稍后重试或联系管理员')
    openid = result.get('openid')
    if not isinstance(openid, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', openid):
        raise WeChatError(502, '微信登录服务未返回有效身份')
    # Do not persist or return session_key, unionid, access tokens or upstream errors.
    return appid, openid
