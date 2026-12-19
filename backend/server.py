"""Family ledger API and static frontend. Python 3.9+, standard library only."""
from datetime import date, datetime, timezone
import base64
import binascii
import hashlib
import hmac
import ipaddress
import json
import logging
from logging.handlers import RotatingFileHandler
import sys
import uuid
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from http.cookies import SimpleCookie
from urllib.parse import urlsplit, parse_qs
import store
import vision
import wechat_auth
import accounts
import transport
from files import parse_file
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("LEDGER_DB", ROOT / "backend" / "data" / "ledger.sqlite3"))
PUBLIC_ORIGIN = os.environ.get("LEDGER_ORIGIN", "http://localhost:8080").rstrip("/")
SECURE = PUBLIC_ORIGIN.startswith("https://")
MAX_BODY = 12 * 1024 * 1024



SAFE_LOG_PATHS = frozenset(['/api/health','/api/setup-status','/api/privacy','/api/register','/api/login','/api/logout','/api/me','/api/wechat/status','/api/wechat/login','/api/wechat/bind','/api/wechat/unbind','/api/ledger','/api/files/parse','/api/vision/config','/api/vision/test','/api/vision/extract','/api/invites','/api/members/role','/api/members/remove','/api/members/transfer','/api/family/create','/api/family/join','/api/family/leave','/api/account/password','/api/account/close','/api/account/recover-wechat','/api/ops/status','/api/evidence'])

def configure_logs():
    folder = DB_PATH.parent / 'logs'
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder.chmod(0o700)
    handler = RotatingFileHandler(folder / 'service.jsonl', maxBytes=1024*1024, backupCount=2, encoding='utf8')
    Path(handler.baseFilename).chmod(0o600)
    handler.setFormatter(logging.Formatter('%(message)s'))
    logger = logging.getLogger('ledger')
    for old in logger.handlers[:]:
        old.close()
        logger.removeHandler(old)
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False


def connect():
    db = sqlite3.connect(DB_PATH, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users(
          id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL,
          salt TEXT NOT NULL, password_hash TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS households(
          id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT,
          revision INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS memberships(
          user_id TEXT PRIMARY KEY REFERENCES users(id),
          household_id TEXT NOT NULL REFERENCES households(id),
          role TEXT NOT NULL CHECK(role IN ('owner','editor','viewer')));
        CREATE TABLE IF NOT EXISTS sessions(
          digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
          csrf TEXT NOT NULL, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS wechat_bindings(
          appid TEXT NOT NULL, openid TEXT NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id), created INTEGER NOT NULL,
          PRIMARY KEY(appid,openid), UNIQUE(appid,user_id));
        CREATE TABLE IF NOT EXISTS wechat_codes(
          digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS invites(
          digest TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id),
          role TEXT NOT NULL CHECK(role IN ('editor','viewer')), expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS audit(
          id INTEGER PRIMARY KEY, household_id TEXT NOT NULL,
          user_id TEXT NOT NULL, action TEXT NOT NULL, revision INTEGER, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts(
          key TEXT PRIMARY KEY, count INTEGER NOT NULL, started INTEGER NOT NULL);
        """)

        db.execute("""CREATE TABLE IF NOT EXISTS vision_config(
          household_id TEXT PRIMARY KEY REFERENCES households(id),
          endpoint TEXT NOT NULL, model TEXT NOT NULL, api_key TEXT NOT NULL)""")
        db.execute("CREATE TABLE IF NOT EXISTS vision_test_attempts(household_id TEXT PRIMARY KEY, started INTEGER NOT NULL)")
        accounts.init_schema(db)
        store.init_store(db)
        store.migrate(db)
        store.compact_receipts(db)
        accounts.replay_deletions(db, DB_PATH.parent / 'deletions.jsonl')
    with connect() as db:
        accounts.flush_deletions(db, DB_PATH.parent / 'deletions.jsonl')


class APIError(Exception):
    def __init__(self, status, message, code=""):
        self.status, self.message, self.code = status, message, code


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def check_order(order, members):
    if not isinstance(order, dict):
        raise APIError(400, "订单资料无效")
    if not isinstance(order.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", order["id"]):
        raise APIError(400, "订单标识无效")
    if not all(isinstance(order.get(k, ""), str) and len(order.get(k, "")) <= limit for k, limit in (("name",150),("platform",50),("orderId",100),("category",100),("subcategory",100))):
        raise APIError(400, "订单字段无效")
    if type(order.get("cents")) is not int or not 0 < order["cents"] <= 99999999900 or order.get("member") not in members or order.get("status") not in ("unmatched", "linked"):
        raise APIError(400, "订单金额、成员或状态无效")
    if not isinstance(order.get("items"), list) or len(order["items"])>20 or not all(isinstance(x,str) and len(x)<=150 for x in order["items"]):
        raise APIError(400, "订单商品无效")
    try:
        date.fromisoformat(order.get("date", ""))
    except (TypeError, ValueError):
        raise APIError(400, "订单日期无效")
    if order.get("paymentId") and (not isinstance(order["paymentId"], str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}",order["paymentId"])):
        raise APIError(400, "订单关联标识无效")
    evidence = order.get("evidence", "")
    if evidence and (not isinstance(evidence,str) or len(evidence)>65000 or not re.fullmatch(r"data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+",evidence)):
        raise APIError(400, "订单截图无效")


def check_state(data):
    if not isinstance(data, dict):
        raise APIError(400, "账本格式错误")
    for field in ("entries", "accounts", "taxonomy", "members", "batches", "recurring"):
        if not isinstance(data.get(field), list):
            raise APIError(400, "账本缺少 " + field)
    if not data["members"] or not all(isinstance(m, str) and len(m) <= 100 for m in data["members"]):
        raise APIError(400, "成员格式错误")
    for field in ("rules", "budgets"):
        if not isinstance(data.get(field), dict):
            raise APIError(400, "规则或预算格式错误")
    for field in ("accountAliases", "merchantAliases"):
        aliases = data.get(field, {})
        if not isinstance(aliases, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in aliases.items()):
            raise APIError(400, "别名映射无效")
    preferences = data.get("preferences", {})
    if not isinstance(preferences, dict):
        raise APIError(400, "家庭设置无效")
    family_name = preferences.get("familyName")
    if "familyName" in preferences and (not isinstance(family_name, str) or not family_name.strip() or len(family_name.encode("utf-16-le")) // 2 > 20 or re.search(r"[\x00-\x1f\x7f]", family_name)):
        raise APIError(400, "家庭名称须为 1–20 个字符")
    ids = set()
    for entry in data["entries"]:
        if not isinstance(entry, dict):
            raise APIError(400, "交易格式错误")
        identifier = entry.get("id", "")
        if not isinstance(identifier, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", identifier) or identifier in ids:
            raise APIError(400, "交易标识无效或重复")
        ids.add(identifier)
        if type(entry.get("cents")) is not int or not 0 < entry["cents"] <= 99999999900:
            raise APIError(400, "交易金额无效")
        if entry.get("type") not in ("expense", "income", "refund", "transfer", "unknown") or entry.get("status") not in ("posted", "pending"):
            raise APIError(400, "交易状态无效")
        if not all(isinstance(entry.get(k), str) for k in ("name", "date", "category", "source")):
            raise APIError(400, "交易字段无效")
        try:
            date.fromisoformat(entry["date"])
        except ValueError:
            raise APIError(400, "交易日期无效")
        if entry.get("evidence") and not re.fullmatch(r"data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+", str(entry["evidence"])):
            raise APIError(400, "图片格式无效")
        if entry.get("linked") and (not isinstance(entry["linked"], list) or not all(isinstance(x, dict) and isinstance(x.get("source"), str) for x in entry["linked"])):
            raise APIError(400, "来源关联无效")
        if entry.get("member") not in data["members"]:
            raise APIError(400, "交易成员不存在")
    for field in ("accounts", "batches", "recurring"):
        seen = set()
        for item in data[field]:
            if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", item["id"]) or item["id"] in seen:
                raise APIError(400, "记录标识无效或重复")
            seen.add(item["id"])
    if not all(isinstance(a.get("name"), str) and isinstance(a.get("type"), str) and a.get("owner") in data["members"] and type(a.get("active")) is bool for a in data["accounts"]):
        raise APIError(400, "账户格式无效")
    if not all(isinstance(c, dict) and isinstance(c.get("name"), str) and type(c.get("active")) is bool and isinstance(c.get("children"), list) and all(isinstance(x, dict) and isinstance(x.get("name"), str) and type(x.get("active")) is bool for x in c["children"]) for c in data["taxonomy"]):
        raise APIError(400, "分类格式无效")
    if not any(c["name"] == "资金转移" and c["active"] for c in data["taxonomy"]):
        raise APIError(400, "缺少资金转移类别")
    if not all(isinstance(r, dict) and isinstance(r.get("category"), str) and isinstance(r.get("subcategory", ""), str) or isinstance(r, str) for r in data["rules"].values()):
        raise APIError(400, "分类规则无效")
    if not all(isinstance(key, str) and re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", key) and type(value) is int and 0 <= value <= 99999999900 for key, value in data["budgets"].items()):
        raise APIError(400, "预算无效")
    if not all(isinstance(r.get("name"), str) and isinstance(r.get("category"), str) and r.get("member") in data["members"] and type(r.get("active")) is bool and type(r.get("cents")) is int and r["cents"] > 0 and type(r.get("day")) is int and 1 <= r["day"] <= 31 for r in data["recurring"]):
        raise APIError(400, "固定支出格式无效")
    if not all(isinstance(b.get("source"), str) for b in data["batches"]):
        raise APIError(400, "批次格式无效")
    order_ids, payment_ids = set(), set()
    for batch in data["batches"]:
        orders = batch.get("orders", [])
        if not isinstance(orders, list) or len(orders)>150:
            raise APIError(400, "订单列表无效")
        for order in orders:
            check_order(order, data["members"])
            if order["id"] in order_ids:
                raise APIError(400, "订单标识重复")
            order_ids.add(order["id"])
            payment = next((t for t in data["entries"] if t["id"]==order.get("paymentId")), None)
            if order["status"]=="linked" and payment:
                if payment["type"]!="expense" or payment["member"]!=order["member"] or payment["cents"]!=order["cents"] or payment.get("currency","CNY")!=order.get("currency","CNY") or payment["id"] in payment_ids:
                    raise APIError(400, "订单与支付账单的实付金额、成员或关联关系不一致，请先解除关联")
                payment_ids.add(payment["id"])



class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def response(self, status, data, cookie=None):
        if self.headers.get('X-Ledger-Transport')=='compact-v1' and urlsplit(self.path).path in ('/api/ledger','/api/wechat/login','/api/login','/api/register'):
            data=transport.compact(data)
        request_id = getattr(self, 'request_id', uuid.uuid4().hex)
        elapsed = int((time.monotonic()-getattr(self, 'request_started', time.monotonic()))*1000)
        path = urlsplit(self.path).path
        if path not in SAFE_LOG_PATHS:
            path = '/api/unknown'
        logging.getLogger('ledger').log(logging.ERROR if status >= 500 else logging.INFO, json.dumps(dict(time=datetime.now(timezone.utc).isoformat(),requestId=request_id,path=path,status=status,milliseconds=max(0,elapsed),errorType=getattr(self,'error_kind','')),separators=(',',':')))

        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("X-Request-Id", request_id)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise APIError(400, "请求长度错误")
        if not 0 < size <= MAX_BODY:
            raise APIError(413, "请求内容过大或为空")
        try:
            body = json.loads(self.rfile.read(size))
        except (ValueError, UnicodeDecodeError):
            raise APIError(400, "JSON 格式错误")
        if not isinstance(body, dict):
            raise APIError(400, "请求格式错误")
        return body

    def auth(self, db, mutation=False, require_member=True):
        cookies = SimpleCookie()
        try:
            cookies.load(self.headers.get("Cookie", ""))
            token = cookies["ledger_session"].value
        except (KeyError, ValueError):
            raise APIError(401, "请登录", "session_expired")
        user = db.execute("""
          SELECT u.id,u.username,m.household_id,m.role,s.csrf
          FROM sessions s JOIN users u ON u.id=s.user_id
          LEFT JOIN memberships m ON m.user_id=u.id
          WHERE s.digest=? AND s.expires>?
        """, (digest(token), int(time.time()))).fetchone()
        if not user:
            raise APIError(401, "登录已过期", "session_expired")
        if mutation and not hmac.compare_digest(self.headers.get("X-CSRF-Token", ""), user["csrf"]):
            raise APIError(403, "请刷新登录状态后重试")
        if require_member and not user["household_id"]:
            raise APIError(403, "请先创建家庭或使用邀请码加入家庭")
        return user

    def issue_session(self, db, user_id):
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
        db.execute("DELETE FROM sessions WHERE expires<=?", (int(time.time()),))
        db.execute("INSERT INTO sessions VALUES(?,?,?,?)", (digest(token), user_id, csrf, int(time.time()) + 7 * 86400))
        cookie = "ledger_session=" + token + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800"
        if SECURE:
            cookie += "; Secure"
        return cookie

    def profile(self, db, user_id, csrf):
        user=db.execute('SELECT u.id,u.username,m.household_id,m.role FROM users u LEFT JOIN memberships m ON m.user_id=u.id WHERE u.id=?',(user_id,)).fetchone()
        hid=user['household_id']
        roster=[dict(r) for r in db.execute("SELECT u.id,u.username,m.role,COALESCE(p.avatar,'') avatar FROM memberships m JOIN users u ON u.id=m.user_id LEFT JOIN wechat_profiles p ON p.user_id=u.id WHERE m.household_id=?",(hid,))]
        name=db.execute('SELECT name FROM households WHERE id=?',(hid,)).fetchone()
        bound=db.execute('SELECT 1 FROM wechat_bindings WHERE appid=? AND user_id=?',(wechat_auth.configuration()[0],user_id)).fetchone()
        personal = db.execute('SELECT avatar,passwordless FROM wechat_profiles WHERE user_id=?',(user_id,)).fetchone()
        return dict(avatar=personal['avatar'] if personal else '',passwordless=bool(personal and personal['passwordless']),username=user['username'],userId=user_id,role=user['role'] or 'unassigned',needsFamily=not bool(hid),householdId=hid,csrf=csrf,familyName=name[0] if name else '',roster=roster,wechatBound=bool(bound))

    def signed_in(self, db, user_id, bootstrap=False):
        cookie=self.issue_session(db,user_id)
        if not bootstrap:return {'ok':True},cookie
        token=SimpleCookie(cookie)['ledger_session'].value
        csrf=db.execute('SELECT csrf FROM sessions WHERE digest=?',(digest(token),)).fetchone()[0]
        me=self.profile(db,user_id,csrf)
        result={'ok':True,'user':me}
        if me['householdId']:
            rev=db.execute('SELECT revision FROM households WHERE id=?',(me['householdId'],)).fetchone()[0]
            result['ledger']={'revision':rev,'data':store.state_from_records(db,me['householdId'])}
        return result,cookie

    def rate_limit(self, db):
        # Persist failures across restarts and apply across login names from the same address.
        key = self.client_address[0]
        if os.environ.get("LEDGER_TRUST_PROXY") == "1" and key in ("127.0.0.1", "::1"):
            try:
                key = str(ipaddress.ip_address(self.headers.get("X-Real-IP", "")))
            except ValueError:
                raise APIError(400, "客户端地址无效")
        now = int(time.time())
        row = db.execute("SELECT * FROM attempts WHERE key=?", (key,)).fetchone()
        if row and now - row["started"] < 900 and row["count"] >= 30:
            raise APIError(429, "尝试次数过多，请稍后再试")
        if not row or now - row["started"] >= 900:
            db.execute("INSERT OR REPLACE INTO attempts VALUES(?,?,?)", (key, 1, now))
        else:
            db.execute("UPDATE attempts SET count=count+1 WHERE key=?", (key,))

    def claim_wechat_code(self, db, code):
        now = int(time.time())
        db.execute("DELETE FROM wechat_codes WHERE expires<=?", (now,))
        hashed = digest(code)
        if db.execute("SELECT 1 FROM wechat_codes WHERE digest=?", (hashed,)).fetchone():
            raise APIError(401, "微信凭证已使用，请重试")
        db.execute("INSERT INTO wechat_codes VALUES(?,?)", (hashed, now + 600))

    def do_GET(self):
        if self.path.startswith("/api/"):
            self.handle_api()
        else:
            self.static()

    def do_POST(self):
        self.handle_api()

    def do_PATCH(self):
        self.handle_api()

    def do_PUT(self):
        self.handle_api()

    def handle_api(self):
        self.request_id = uuid.uuid4().hex
        self.request_started = time.monotonic()
        self.error_kind = ""
        try:
            if self.command != "GET" and self.headers.get("Origin") != PUBLIC_ORIGIN:
                raise APIError(403, "请求来源不匹配")
            with connect() as db:
                if urlsplit(self.path).path in ("/api/register", "/api/login", "/api/wechat/login", "/api/wechat/bind", "/api/wechat/unbind", "/api/account/recover-wechat", "/api/account/password", "/api/account/close", "/api/family/leave", "/api/members/remove", "/api/members/transfer") and self.command == "POST":
                    self.rate_limit(db)
                    db.commit()
                result, cookie = self.route(db)
            with connect() as journal_db:
                accounts.flush_deletions(journal_db, DB_PATH.parent / 'deletions.jsonl')
            self.response(200, result, cookie)
        except wechat_auth.WeChatError as error:
            self.response(error.status, {"error": error.message})
        except APIError as error:
            self.response(error.status, {"error": error.message, "code": error.code})
        except sqlite3.IntegrityError:
            self.response(409, {"error": "用户名已存在，或数据发生冲突"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            self.error_kind = type(error).__name__
            self.response(500, {"error": "服务器处理失败，请稍后重试"})

    def route(self, db):
        path, method = urlsplit(self.path).path, self.command
        if path == "/api/health" and method == "GET":
            return {"ok": True, "database": "sqlite", "version": "0.14.0"}, None
        if path == "/api/privacy" and method == "GET":
            return {"version": accounts.PRIVACY_VERSION, "registrationConsentRequired": True}, None
        if path == "/api/setup-status" and method == "GET":
            return {"needsSetup": db.execute("SELECT 1 FROM users LIMIT 1").fetchone() is None}, None
        if path in ("/api/register", "/api/login") and method == "POST":
            body = self.body()
            username, password = body.get("username"), body.get("password")
            if not isinstance(username, str) or not 1 <= len(username) <= 40 or (path == "/api/register" and not re.fullmatch(r"[A-Za-z0-9_.-]{3,40}", username)):
                raise APIError(400, "用户名需为 3–40 位字母、数字或 ._-")
            if not isinstance(password, str) or not 1 <= len(password) <= 128:
                raise APIError(400, "请输入有效密码（不超过 128 位）")
            if path == "/api/register":
                if body.get("privacyAccepted") is not True or body.get("privacyVersion") != accounts.PRIVACY_VERSION:
                    raise APIError(400, "注册前请阅读并同意隐私说明；旧版请先更新")
                if not 8 <= len(password) <= 128 or not all(re.search(pattern, password) for pattern in (r"[A-Z]", r"[a-z]", r"[0-9]")):
                    raise APIError(400, "密码至少 8 位，须包含大写字母、小写字母和数字")
                user_id, salt = secrets.token_hex(16), secrets.token_hex(16)
                hashed = password_hash(password, salt)
                db.execute("BEGIN IMMEDIATE")
                code = body.get("invite", "")
                if not isinstance(code, str):
                    raise APIError(400, "邀请格式错误")
                code = code.strip()
                if body.get("joinFamily") and not code:
                    raise APIError(400, "请填写家庭邀请码，或重新打开家人发来的注册链接")
                if code:
                    invitation = db.execute("SELECT * FROM invites WHERE digest=? AND expires>?", (digest(code), int(time.time()))).fetchone()
                    if not invitation:
                        raise APIError(400, "邀请码无效或已使用")
                    household_id, role = invitation["household_id"], invitation["role"]
                    db.execute("DELETE FROM invites WHERE digest=?", (digest(code),))
                else:
                    household_id, role = secrets.token_hex(16), "owner"
                    db.execute("INSERT INTO households(id,name) VALUES(?,?)", (household_id, username + "的家庭"))
                db.execute("INSERT INTO users VALUES(?,?,?,?)", (user_id, username, salt, hashed))
                db.execute("INSERT INTO memberships VALUES(?,?,?)", (user_id, household_id, role))
                accounts.remember_membership(db, user_id, household_id)
                db.execute("INSERT INTO privacy_consents VALUES(?,?,?)", (user_id, accounts.PRIVACY_VERSION, int(time.time())))
            else:
                user = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
                salt = user["salt"] if user else "00" * 16
                hashed = password_hash(password, salt)
                if not user or not hmac.compare_digest(hashed, user["password_hash"]):
                    raise APIError(401, "用户名或密码错误")
                user_id = user["id"]
            return self.signed_in(db,user_id,body.get('bootstrap') is True)
        if path == "/api/wechat/status" and method == "GET":
            return {"enabled": wechat_auth.enabled()}, None
        if path == "/api/wechat/login" and method == "POST":
            body = self.body()
            appid, openid = wechat_auth.exchange(body.get("code"))
            if not db.in_transaction:
                db.execute("BEGIN IMMEDIATE")
            self.claim_wechat_code(db, body["code"])
            binding = db.execute("SELECT user_id FROM wechat_bindings WHERE appid=? AND openid=?", (appid, openid)).fetchone()
            invite = body.get('invite', '')
            if invite:
                if not isinstance(invite, str) or len(invite) > 100:
                    raise APIError(400, '邀请码格式错误')
                invitation = db.execute('SELECT * FROM invites WHERE digest=? AND expires>?', (digest(invite.strip()), int(time.time()))).fetchone()
                if not invitation:
                    receipt = db.execute('SELECT r.user_id FROM wechat_invite_receipts r JOIN memberships m ON m.user_id=r.user_id AND m.household_id=r.household_id WHERE r.digest=? AND r.expires>?', (digest(invite.strip()), int(time.time()))).fetchone()
                    if receipt and binding and receipt['user_id'] == binding['user_id']:
                        return self.signed_in(db, binding['user_id'], body.get('bootstrap') is True)
                    raise APIError(400, '邀请码无效、已过期或已使用，请家人重新邀请')
                if body.get('privacyAccepted') is not True or body.get('privacyVersion') != accounts.PRIVACY_VERSION:
                    raise APIError(400, '请先阅读并同意隐私与数据说明')
                hid = invitation['household_id']
                if binding:
                    uid = binding['user_id']
                    member = db.execute('SELECT household_id FROM memberships WHERE user_id=?', (uid,)).fetchone()
                    if member:
                        if member['household_id'] != hid:
                            raise APIError(409, '当前微信已有其他家庭，请先退出原家庭')
                        return self.signed_in(db, uid, body.get('bootstrap') is True)
                else:
                    nickname = body.get('nickname', '')
                    if not isinstance(nickname, str) or len(nickname) > 24 or re.search(r'[\x00-\x1f\x7f]', nickname):
                        raise APIError(400, '昵称最多24个字符')
                    nickname = nickname.strip() or '微信家人'
                    username = nickname
                    while db.execute('SELECT 1 FROM users WHERE username=?', (username,)).fetchone():
                        username = nickname + '·' + secrets.token_hex(3)
                    avatar = body.get('avatar', '')
                    if not isinstance(avatar, str) or len(avatar) > 16000:
                        raise APIError(400, '头像格式无效或过大，请重新选择')
                    if avatar:
                        match = re.fullmatch(r'data:image/(png|jpeg);base64,([A-Za-z0-9+/=]+)', avatar)
                        try:
                            image = base64.b64decode(match[2], validate=True) if match else b''
                        except binascii.Error:
                            image = b''
                        if not image or not (image.startswith(b'\x89PNG\r\n\x1a\n') if match[1] == 'png' else image.startswith(b'\xff\xd8\xff')):
                            raise APIError(400, '头像格式无效，请重新选择')
                    uid, salt = secrets.token_hex(16), secrets.token_hex(16)
                    db.execute('INSERT INTO users VALUES(?,?,?,?)', (uid, username, salt, password_hash(secrets.token_urlsafe(48), salt)))
                    db.execute('INSERT INTO wechat_bindings VALUES(?,?,?,?)', (appid, openid, uid, int(time.time())))
                    db.execute('INSERT INTO wechat_profiles VALUES(?,?,1)', (uid, avatar))
                db.execute('INSERT INTO memberships VALUES(?,?,?)', (uid, hid, invitation['role']))
                accounts.remember_membership(db, uid, hid)
                db.execute('INSERT OR IGNORE INTO privacy_consents VALUES(?,?,?)', (uid, accounts.PRIVACY_VERSION, int(time.time())))
                db.execute('DELETE FROM invites WHERE digest=?', (invitation['digest'],))
                db.execute('DELETE FROM wechat_invite_receipts WHERE expires<=?', (int(time.time()),))
                db.execute('INSERT INTO wechat_invite_receipts VALUES(?,?,?,?)', (invitation['digest'], uid, hid, invitation['expires']))
                return self.signed_in(db, uid, body.get('bootstrap') is True)
            if not binding:
                return {"needsBinding": True}, None
            return self.signed_in(db,binding['user_id'],body.get('bootstrap') is True)
        if path == "/api/account/recover-wechat" and method == "POST":
            body = self.body()
            if not accounts.strong_password(body.get('newPassword')):
                raise APIError(400, '新密码至少8位，包含大小写字母和数字')
            appid, openid = wechat_auth.exchange(body.get('code'))
            db.execute('BEGIN IMMEDIATE')
            self.claim_wechat_code(db, body['code'])
            binding = db.execute('SELECT u.id FROM wechat_bindings w JOIN users u ON u.id=w.user_id WHERE w.appid=? AND w.openid=?', (appid, openid)).fetchone()
            if not binding:
                raise APIError(400, '当前微信未绑定可恢复的账号，请使用原账号登录')
            salt = secrets.token_hex(16)
            db.execute('UPDATE users SET salt=?,password_hash=? WHERE id=?', (salt, password_hash(body['newPassword'], salt), binding['id']))
            db.execute('UPDATE wechat_profiles SET passwordless=0 WHERE user_id=?', (binding['id'],))
            db.execute('DELETE FROM sessions WHERE user_id=?', (binding['id'],))
            return {'ok': True}, None
        if not db.in_transaction:
            db.execute("BEGIN IMMEDIATE" if method != "GET" else "BEGIN")
        user = self.auth(db, method != "GET", require_member=False)
        household_id = user["household_id"]
        handled = accounts.handle(self, db, path, method, user, APIError, password_hash, digest)
        if handled is not None:
            return handled
        if path == "/api/me" and method == "GET":
            return self.profile(db,user['id'],user['csrf']),None
        if path in ("/api/wechat/bind", "/api/wechat/unbind", "/api/account/recover-wechat", "/api/account/password", "/api/account/close", "/api/family/leave", "/api/members/remove", "/api/members/transfer") and method == "POST":
            body = self.body()
            password = body.get("password")
            account = db.execute("SELECT salt,password_hash FROM users WHERE id=?", (user["id"],)).fetchone()
            if not isinstance(password, str) or not 1 <= len(password) <= 128:
                raise APIError(400, "请输入账本登录密码确认操作")
            if not hmac.compare_digest(password_hash(password, account["salt"]), account["password_hash"]):
                raise APIError(401, "账本密码错误，未修改微信绑定")
            if path.endswith("/bind"):
                appid, openid = wechat_auth.exchange(body.get("code"))
                if not db.in_transaction:
                    db.execute("BEGIN IMMEDIATE")
                self.claim_wechat_code(db, body["code"])
                existing = db.execute("SELECT user_id,openid FROM wechat_bindings WHERE appid=? AND (openid=? OR user_id=?)", (appid, openid, user["id"])).fetchall()
                if any(row["user_id"] != user["id"] or row["openid"] != openid for row in existing):
                    raise APIError(409, "微信或账本账号已有其他绑定，请先在原账号中解绑")
                db.execute("INSERT OR IGNORE INTO wechat_bindings VALUES(?,?,?,?)", (appid, openid, user["id"], int(time.time())))
                db.execute("INSERT INTO audit(household_id,user_id,action,created) VALUES(?,?,?,?)", (household_id, user["id"], "wechat_bind", int(time.time())))
                return {"ok": True}, None
            db.execute("DELETE FROM wechat_bindings WHERE appid=? AND user_id=?", (wechat_auth.configuration()[0], user["id"]))
            db.execute("DELETE FROM sessions WHERE user_id=?", (user["id"],))
            db.execute("INSERT INTO audit(household_id,user_id,action,created) VALUES(?,?,?,?)", (household_id, user["id"], "wechat_unbind", int(time.time())))
            return {"ok": True}, "ledger_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
        if path == "/api/logout" and method == "POST":
            db.execute("DELETE FROM sessions WHERE user_id=? AND csrf=?", (user["id"], user["csrf"]))
            return {"ok": True}, "ledger_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
        if not household_id:
            raise APIError(403, "请先创建家庭或使用邀请码加入家庭")
        if path=='/api/evidence' and method=='GET':
            ref=parse_qs(urlsplit(self.path).query).get('ref',[''])[0]
            if not re.fullmatch(r'ledger-evidence:[0-9a-f]{64}',ref):raise APIError(400,'截图引用无效')
            image=transport.evidence_index(store.state_from_records(db,household_id)).get(ref)
            if not image:raise APIError(404,'截图不存在或已删除，请刷新后重试')
            return {'evidence':image},None
        if path == "/api/ops/status" and method == "GET":
            if user["role"] != "owner":
                raise APIError(403, "仅所有者可查看运行状态")
            file = DB_PATH.parent / "ops-status.json"
            return json.loads(file.read_text()) if file.is_file() else {"state":"unknown", "issues":["运行监测尚未生成状态"]}, None
        if path == "/api/vision/config" and method in ("GET", "PUT"):
            config = db.execute("SELECT * FROM vision_config WHERE household_id=?", (household_id,)).fetchone()
            if method == "GET":
                return {"endpoint": config["endpoint"] if config else vision.KIMI_ENDPOINT, "model": config["model"] if config else vision.KIMI_MODEL, "hasKey": bool(config and config["api_key"]), "canConfigure": user["role"] == "owner"}, None
            if user["role"] != "owner":
                raise APIError(403, "仅家庭所有者可以配置模型")
            try:
                endpoint, model, key = vision.validate_config(self.body(), config)
            except vision.VisionError as error:
                raise APIError(400, str(error))
            db.execute("INSERT OR REPLACE INTO vision_config VALUES(?,?,?,?)", (household_id, endpoint, model, key))
            return {"ok": True}, None
        if path == "/api/vision/test" and method == "POST":
            if user["role"] != "owner":
                raise APIError(403, "仅家庭所有者可以测试模型配置")
            config = db.execute("SELECT * FROM vision_config WHERE household_id=?", (household_id,)).fetchone()
            try:
                endpoint, model, key = vision.validate_config(self.body(), config)
            except vision.VisionError as error:
                raise APIError(400, str(error))
            now = int(time.time())
            if not db.in_transaction:
                db.execute("BEGIN IMMEDIATE")
            recent = db.execute("SELECT started FROM vision_test_attempts WHERE household_id=?", (household_id,)).fetchone()
            if recent and now - recent["started"] < 10:
                raise APIError(429, "请等待 10 秒后再测试连接")
            db.execute("INSERT OR REPLACE INTO vision_test_attempts VALUES(?,?)", (household_id, now))
            db.commit()
            return vision.test_connection({"endpoint": endpoint, "model": model, "api_key": key}), None
        if path == "/api/vision/extract" and method == "POST":
            if user["role"] == "viewer":
                raise APIError(403, "只读成员不能导入截图")
            config = db.execute("SELECT * FROM vision_config WHERE household_id=?", (household_id,)).fetchone()
            if not config:
                raise APIError(400, "请先在模型设置中配置多模态大模型")
            # Serialize calls per household; release the DB transaction before external requests.
            now = int(time.time())
            db.execute("CREATE TABLE IF NOT EXISTS vision_jobs(household_id TEXT PRIMARY KEY, expires INTEGER NOT NULL)")
            if not db.in_transaction:
                db.execute("BEGIN IMMEDIATE")
            job = db.execute("SELECT expires FROM vision_jobs WHERE household_id=?", (household_id,)).fetchone()
            if job and job["expires"] > now:
                raise APIError(429, "家庭正在识别截图，请等待完成后重试")
            try:
                images = vision.validate_images(self.body())
            except vision.VisionError as error:
                raise APIError(400, str(error))
            db.execute("INSERT OR REPLACE INTO vision_jobs VALUES(?,?)", (household_id, now + 100))
            db.commit()
            try:
                ledger = store.state_from_records(db, household_id) or {}
                taxonomy = {c["name"]: [child["name"] for child in c.get("children", []) if child.get("active") and not child.get("deleted")]
                            for c in ledger.get("taxonomy", []) if c.get("active") and not c.get("deleted")}
                if not taxonomy:
                    taxonomy = {name: [] for name in ["餐饮", "日用购物", "交通", "居住", "教育", "医疗", "娱乐", "工资"]}
                taxonomy.setdefault("资金转移", [])
                kinds = {c["name"]: c.get("kind") or ("income" if re.search("工资|薪资|奖金|利息|收入|红包", c["name"]) else "expense") for c in ledger.get("taxonomy", []) if c["name"] in taxonomy}
                result = vision.request_model(dict(config), images, taxonomy, category_kinds=kinds)
                return vision.normalize_result(result, len(images), taxonomy, category_kinds=kinds, rules={}), None
            except vision.VisionError as error:
                raise APIError(502, str(error))
            finally:
                db.execute("DELETE FROM vision_jobs WHERE household_id=?", (household_id,))
                db.commit()
        if path == "/api/files/parse" and method == "POST":
            try:
                return parse_file(self.body()), None
            except Exception as error:
                if isinstance(error, APIError):
                    raise
                raise APIError(400, "文件读取失败，请检查格式、密码及大小")
        if path == "/api/ledger" and method == "GET":
            if not db.in_transaction:
                db.execute("BEGIN")
            row = db.execute("SELECT revision FROM households WHERE id=?", (household_id,)).fetchone()
            query = parse_qs(urlsplit(self.path).query)
            if "since" in query:
                try:
                    since = int(query["since"][0])
                    if since < 0 or since > row["revision"]:
                        raise ValueError()
                except ValueError:
                    raise APIError(400, "同步版本无效")
                changes = db.execute("SELECT DISTINCT collection,record_id FROM ledger_changes WHERE household_id=? AND revision>?", (household_id, since)).fetchall()
                result = []
                for change in changes:
                    record = db.execute("SELECT data FROM ledger_records WHERE household_id=? AND collection=? AND id=?", (household_id, change["collection"], change["record_id"])).fetchone()
                    result.append({"collection": change["collection"], "id": change["record_id"], "after": json.loads(record["data"]) if record else None})
                return {"revision": row["revision"], "changes": result}, None
            return {"revision": row["revision"], "data": store.state_from_records(db, household_id)}, None
        if path == "/api/ledger" and method in ("PUT", "PATCH"):
            body = self.body()
            if not db.in_transaction:
                db.execute("BEGIN IMMEDIATE")
            user = self.auth(db, True)
            if user["role"] == "viewer":
                raise APIError(403, "只读成员无法修改账本")
            row = db.execute("SELECT revision FROM households WHERE id=?", (household_id,)).fetchone()
            current = store.state_from_records(db, household_id) or {}
            request_id = body.get("requestId")
            payload_hash = digest(store.encoded(body))
            # Fingerprint the exact wire request before expanding references, so
            # retries remain stable even when its original image was later deleted.
            if method == "PATCH":
                if not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", request_id):
                    raise APIError(400, "请求标识无效")
                previous = db.execute("SELECT * FROM sync_requests WHERE household_id=? AND user_id=? AND request_id=?", (household_id, user["id"], request_id)).fetchone()
                if previous:
                    if previous["payload_hash"] != payload_hash:
                        raise APIError(409, "请求标识已用于其他修改")
                    receipt = json.loads(previous["result"])
                    return {"revision": row["revision"], "data": current, "committedRevision": receipt["revision"]}, None
                operations = body.get("operations")
                if not isinstance(operations, list) or len(operations) > 20000 or not all(isinstance(op, dict) for op in operations):
                    raise APIError(400, "修改列表无效")
                try:
                    operations=transport.expand(operations,transport.evidence_index(current))
                    data = store.merge_records(current, operations)
                    data = store.deduplicate(data)
                except store.Conflict as error:
                    raise APIError(409, str(error))
                except (ValueError, KeyError, TypeError):
                    raise APIError(400, "修改内容无效")
            else:
                if type(body.get("revision")) is not int or body["revision"] != row["revision"]:
                    raise APIError(409, "其他成员已更新账本，请先处理同步冲突")
                try:data=transport.expand(body.get('data'),transport.evidence_index(current))
                except ValueError as error:raise APIError(409,str(error))
            check_state(data)
            try:
                store.persist(db, household_id, data, row["revision"] + 1)
            except ValueError as error:
                raise APIError(400, str(error))
            db.execute("INSERT INTO audit(household_id,user_id,action,revision,created) VALUES(?,?,?,?,?)",
                       (household_id, user["id"], "patch" if method == "PATCH" else "save", row["revision"] + 1, int(time.time())))
            result = {"revision": row["revision"] + 1, "data": data}
            if method == "PATCH":
                result["committedRevision"] = row["revision"] + 1
            if method == "PATCH":
                db.execute("INSERT INTO sync_requests VALUES(?,?,?,?,?)",
                           (household_id, user["id"], request_id, payload_hash, store.receipt(row["revision"] + 1)))
            return result, None
        if path == "/api/invites" and method == "POST":
            if user["role"] != "owner":
                raise APIError(403, "仅所有者可以邀请")
            role = self.body().get("role")
            if role not in ("editor", "viewer"):
                raise APIError(400, "邀请角色无效")
            code = secrets.token_urlsafe(24)
            db.execute("INSERT INTO invites VALUES(?,?,?,?)", (digest(code), household_id, role, int(time.time()) + 86400))
            return {"code": code, "expiresIn": 86400}, None
        if path == "/api/members/role" and method == "POST":
            if user["role"] != "owner":
                raise APIError(403, "仅所有者可以修改权限")
            body = self.body()
            if body.get("role") not in ("editor", "viewer"):
                raise APIError(400, "请选择可编辑或只读")
            updated = db.execute("UPDATE memberships SET role=? WHERE user_id=? AND household_id=? AND role!='owner'",
                                 (body["role"], body.get("userId"), household_id))
            if not updated.rowcount:
                raise APIError(404, "成员不存在或为所有者")
            return {"ok": True}, None
        raise APIError(404, "接口不存在")

    def static(self):
        # Explicit whitelist prevents database files and server code from being served.
        assets = {"": "index.html", "index.html": "index.html", "mobile.html": "mobile.html", "privacy.html": "privacy.html",
                  "phone-ui.js": "phone-ui.js", "style.css": "style.css", "mobile.js": "mobile.js", "ledger.js": "ledger.js", "features.js": "features.js",
                  "app.js": "app.js", "sync.js": "sync.js", "adapters.js": "adapters.js", "reconcile.js": "reconcile.js", "orders.js": "orders.js", "annual.js": "annual.js"}
        name = self.path.split("?", 1)[0].lstrip("/")
        if name not in assets:
            self.response(404, {"error": "文件不存在"})
            return
        file = ROOT / assets[name]
        content = file.read_bytes()
        mime = {".html": "text/html", ".css": "text/css", ".js": "application/javascript"}[file.suffix]
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    configure_logs()
    init_db()
    port = int(os.environ.get("PORT", "8080"))
    host = os.environ.get("LEDGER_HOST", "127.0.0.1")
    print("家庭记账服务 · " + PUBLIC_ORIGIN, flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
