"""Account/family lifecycle, with shared-history preservation and deletion replay."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import time

PRIVACY_VERSION = '2026-12-16'


def init_schema(db):
    db.executescript('''
    CREATE TABLE IF NOT EXISTS wechat_invite_receipts(digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, household_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS wechat_profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, avatar TEXT NOT NULL DEFAULT '', passwordless INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS privacy_consents(user_id TEXT NOT NULL,version TEXT NOT NULL,accepted INTEGER NOT NULL,PRIMARY KEY(user_id,version));
    CREATE TABLE IF NOT EXISTS membership_history(user_id TEXT NOT NULL,household_id TEXT NOT NULL,joined INTEGER NOT NULL,left_at INTEGER,PRIMARY KEY(user_id,household_id));
    CREATE TABLE IF NOT EXISTS deletion_events(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,alias TEXT NOT NULL,households TEXT NOT NULL,dissolved TEXT NOT NULL,created INTEGER NOT NULL,successors TEXT NOT NULL DEFAULT '{}');
    ''')
    if 'successors' not in {r[1] for r in db.execute('PRAGMA table_info(deletion_events)')}:
        db.execute("ALTER TABLE deletion_events ADD COLUMN successors TEXT NOT NULL DEFAULT '{}'")
    db.execute('INSERT OR IGNORE INTO membership_history(user_id,household_id,joined) SELECT user_id,household_id,? FROM memberships', (int(time.time()),))


def strong_password(value):
    return isinstance(value, str) and 8 <= len(value) <= 128 and all(re.search(pattern, value) for pattern in (r'[a-z]', r'[A-Z]', r'[0-9]'))


def remember_membership(db, uid, hid):
    db.execute('INSERT INTO membership_history VALUES(?,?,?,NULL) ON CONFLICT(user_id,household_id) DO UPDATE SET joined=excluded.joined,left_at=NULL', (uid, hid, int(time.time())))


def scrub_shared_history(db, event):
    """Idempotent: retain money/relations; replace the closed account's attribution."""
    import store
    account = db.execute('SELECT username FROM users WHERE id=?', (event['user_id'],)).fetchone()
    username = account['username'] if account else None
    for hid in event['households']:
        if hid in event['dissolved']:
            for table in ('ledger_records', 'ledger_changes', 'source_records', 'review_tasks', 'account_postings', 'vision_config', 'invites'):
                db.execute('DELETE FROM '+table+' WHERE household_id=?', (hid,))
            db.execute('DELETE FROM memberships WHERE household_id=?', (hid,))
            db.execute('DELETE FROM households WHERE id=?', (hid,))
            continue
        if not username:
            continue
        db.execute('UPDATE households SET name=? WHERE id=? AND name=?', ('家庭账本', hid, username+'的家庭'))
        data = store.state_from_records(db, hid)
        if not data:
            continue
        def visit(value):
            if isinstance(value, dict):
                for field, item in list(value.items()):
                    if field in ('member', 'owner') and item == username:
                        value[field] = event['alias']
                    else:
                        visit(item)
            elif isinstance(value, list):
                for item in value:
                    visit(item)
        visit(data)
        if data.get('preferences', {}).get('familyName') == username+'的家庭':
            data['preferences']['familyName'] = '家庭账本'
        data['members'] = list(dict.fromkeys(event['alias'] if n == username else n for n in data.get('members', [])))
        # Rules that explicitly assign a payer must not recreate the old attribution.
        rev = db.execute('SELECT revision FROM households WHERE id=?', (hid,)).fetchone()
        if rev:
            store.persist(db, hid, data, rev['revision'] + 1)
    for hid, successor in event.get('successors', {}).items():
        if hid in event['dissolved']:
            continue
        current = db.execute("SELECT user_id FROM memberships WHERE household_id=? AND role='owner'", (hid,)).fetchone()
        if not current or current['user_id'] == event['user_id']:
            if not db.execute('SELECT 1 FROM memberships WHERE household_id=? AND user_id=?', (hid, successor)).fetchone():
                raise ValueError('Backup predates the designated successor; use a newer snapshot')
            db.execute("UPDATE memberships SET role='editor' WHERE household_id=? AND role='owner'", (hid,))
            db.execute("UPDATE memberships SET role='owner' WHERE household_id=? AND user_id=?", (hid, successor))
    db.execute('DELETE FROM sessions WHERE user_id=?', (event['user_id'],))
    db.execute('DELETE FROM wechat_bindings WHERE user_id=?', (event['user_id'],))
    db.execute('DELETE FROM memberships WHERE user_id=?', (event['user_id'],))
    db.execute('DELETE FROM privacy_consents WHERE user_id=?', (event['user_id'],))
    db.execute('DELETE FROM users WHERE id=?', (event['user_id'],))


def flush_deletions(db, journal):
    """Independent journal prevents an old database restore reviving closed users."""
    import fcntl
    path = Path(journal)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(path, os.O_RDWR | os.O_APPEND | os.O_CREAT, 0o600)
    with os.fdopen(descriptor, 'a+', encoding='utf8') as stream:
        os.fchmod(stream.fileno(), 0o600)
        fcntl.flock(stream, fcntl.LOCK_EX)
        stream.seek(0)
        known = {json.loads(line)['id'] for line in stream if line.strip()}
        for row in db.execute('SELECT * FROM deletion_events ORDER BY created,id'):
            if row['id'] in known:
                continue
            event = dict(row)
            event['households'] = json.loads(event['households'])
            event['dissolved'] = json.loads(event['dissolved'])
            event['successors'] = json.loads(event.get('successors', '{}'))
            stream.write(json.dumps(event, ensure_ascii=False, separators=(',', ':'))+'\n')
        stream.flush()
        os.fsync(stream.fileno())


def replay_deletions(db, journal):
    path = Path(journal)
    if not path.exists():
        return 0
    count = 0
    for line in path.read_text().splitlines():
        event = json.loads(line)
        if db.execute('SELECT 1 FROM deletion_events WHERE id=?', (event['id'],)).fetchone():
            continue
        scrub_shared_history(db, event)
        db.execute('INSERT INTO deletion_events VALUES(?,?,?,?,?,?,?)', (event['id'], event['user_id'], event['alias'], json.dumps(event['households']), json.dumps(event['dissolved']), event['created'], json.dumps(event.get('successors', {}))))
        count += 1
    return count


def handle(h, db, path, method, user, Error, hash_password, digest):
    routes = {'/api/account/password', '/api/account/close', '/api/family/leave', '/api/family/join', '/api/family/create', '/api/members/remove', '/api/members/transfer'}
    if path not in routes or method != 'POST':
        return None
    body = h.body()
    uid, hid = user['id'], user['household_id']
    # Re-check within the same write transaction to close role-change races.
    if not db.in_transaction:
        db.execute('BEGIN IMMEDIATE')
    user = h.auth(db, True, require_member=False)
    uid, hid = user['id'], user['household_id']
    if path in ('/api/family/create', '/api/family/join'):
        if hid:
            raise Error(409, '你已经加入家庭，请先退出当前家庭')
        if path.endswith('/join'):
            invite = db.execute('SELECT * FROM invites WHERE digest=? AND expires>?', (digest(str(body.get('invite', '')).strip()), int(time.time()))).fetchone()
            if not invite:
                raise Error(400, '邀请码无效或已使用')
            hid, role = invite['household_id'], invite['role']
            db.execute('DELETE FROM invites WHERE digest=?', (invite['digest'],))
        else:
            name = body.get('name', '')
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 20 or re.search(r'[\x00-\x1f\x7f]', name):
                raise Error(400, '家庭名称为1–20个字符')
            hid, role = secrets.token_hex(16), 'owner'
            db.execute('INSERT INTO households(id,name) VALUES(?,?)', (hid, name.strip()))
        db.execute('INSERT INTO memberships VALUES(?,?,?)', (uid, hid, role))
        remember_membership(db, uid, hid)
        return {'ok': True}, None
    account = db.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone()
    password = body.get('password')
    import hmac
    if body.get('code'):
        import wechat_auth
        appid, openid = wechat_auth.exchange(body['code'])
        h.claim_wechat_code(db, body['code'])
        binding = db.execute('SELECT user_id FROM wechat_bindings WHERE appid=? AND openid=?', (appid, openid)).fetchone()
        if not binding or binding['user_id'] != uid:
            raise Error(403, '请使用当前账号绑定的微信验证')
    elif not isinstance(password, str) or not 1 <= len(password) <= 128 or not hmac.compare_digest(hash_password(password, account['salt']), account['password_hash']):
        raise Error(400, '密码不正确，未执行操作')
    if path == '/api/account/password':
        new = body.get('newPassword')
        if not strong_password(new):
            raise Error(400, '新密码至少8位，包含大小写字母和数字')
        salt = secrets.token_hex(16)
        db.execute('UPDATE users SET salt=?,password_hash=? WHERE id=?', (salt, hash_password(new, salt), uid))
        db.execute('UPDATE wechat_profiles SET passwordless=0 WHERE user_id=?', (uid,))
        db.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
        return {'ok': True, 'reauthenticate': True}, None
    if path in ('/api/members/remove', '/api/members/transfer'):
        if user['role'] != 'owner':
            raise Error(403, '仅家庭所有者可以管理成员')
        target = db.execute('SELECT * FROM memberships WHERE user_id=? AND household_id=?', (body.get('userId'), hid)).fetchone()
        if not target or target['user_id'] == uid or target['role'] == 'owner':
            raise Error(400, '请选择当前家庭的其他成员')
        if path.endswith('/transfer'):
            db.execute("UPDATE memberships SET role='editor' WHERE user_id=?", (uid,))
            db.execute("UPDATE memberships SET role='owner' WHERE user_id=?", (target['user_id'],))
        else:
            db.execute('DELETE FROM wechat_invite_receipts WHERE user_id=? AND household_id=?', (target['user_id'], hid))
            db.execute('DELETE FROM memberships WHERE user_id=?', (target['user_id'],))
            db.execute('DELETE FROM sessions WHERE user_id=?', (target['user_id'],))
            db.execute('UPDATE membership_history SET left_at=? WHERE user_id=? AND household_id=?', (int(time.time()), target['user_id'], hid))
        db.execute('DELETE FROM invites WHERE household_id=?', (hid,))
        db.execute('INSERT INTO audit(household_id,user_id,action,created) VALUES(?,?,?,?)', (hid, uid, 'owner_transfer' if path.endswith('/transfer') else 'member_remove', int(time.time())))
        return {'ok': True}, None
    if path == '/api/family/leave':
        if not hid:
            raise Error(400, '你当前没有加入家庭')
        if user['role'] == 'owner':
            raise Error(409, '所有者请先转移管理权，再退出家庭')
        db.execute('DELETE FROM wechat_invite_receipts WHERE user_id=? AND household_id=?', (uid, hid))
        db.execute('DELETE FROM memberships WHERE user_id=?', (uid,))
        db.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
        db.execute('UPDATE membership_history SET left_at=? WHERE user_id=? AND household_id=?', (int(time.time()), uid, hid))
        return {'ok': True, 'reauthenticate': True}, None
    if path == '/api/account/close':
        if body.get('confirmation') != '确认注销':
            raise Error(400, '请输入“确认注销”')
        dissolved = []
        if hid and user['role'] == 'owner':
            count = db.execute('SELECT count(*) FROM memberships WHERE household_id=?', (hid,)).fetchone()[0]
            if count > 1:
                raise Error(409, '请先把家庭管理权转交给另一位成员')
            if body.get('deleteSoleFamily') is not True:
                raise Error(409, '你是家庭唯一成员，请明确确认同时删除该家庭账本')
            dissolved = [hid]
        households = [r[0] for r in db.execute('SELECT household_id FROM membership_history WHERE user_id=?', (uid,))]
        if hid and hid not in households:
            households.append(hid)
        successors = {family: row['user_id'] for family in households for row in db.execute("SELECT user_id FROM memberships WHERE household_id=? AND role='owner'", (family,)) if row['user_id'] != uid}
        event = dict(successors=successors, id=secrets.token_hex(16), user_id=uid, alias='已注销成员·'+secrets.token_hex(3), households=households, dissolved=dissolved, created=int(time.time()))
        scrub_shared_history(db, event)
        db.execute('INSERT INTO deletion_events VALUES(?,?,?,?,?,?,?)', (event['id'], uid, event['alias'], json.dumps(households), json.dumps(dissolved), event['created'], json.dumps(successors)))
        return {'ok': True, 'closed': True}, None
    return None
