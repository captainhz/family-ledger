"""Transactional per-record persistence and optimistic merging for the shared ledger."""
import copy
import json
import time


class Conflict(ValueError):
    pass


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def init_store(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS ledger_records(
      household_id TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL,
      data TEXT NOT NULL, revision INTEGER NOT NULL,
      PRIMARY KEY(household_id,collection,id));
    CREATE TABLE IF NOT EXISTS source_records(
      household_id TEXT NOT NULL, source_key TEXT NOT NULL, transaction_id TEXT NOT NULL,
      batch_id TEXT, data TEXT NOT NULL,
      PRIMARY KEY(household_id,source_key));
    CREATE TABLE IF NOT EXISTS review_tasks(
      household_id TEXT NOT NULL, transaction_id TEXT NOT NULL, kind TEXT NOT NULL,
      data TEXT NOT NULL, PRIMARY KEY(household_id,transaction_id,kind));
    CREATE TABLE IF NOT EXISTS account_postings(
      household_id TEXT NOT NULL, transaction_id TEXT NOT NULL, account_id TEXT NOT NULL,
      cents INTEGER NOT NULL, currency TEXT NOT NULL,
      PRIMARY KEY(household_id,transaction_id,account_id));
    CREATE TABLE IF NOT EXISTS ledger_changes(
      household_id TEXT NOT NULL, revision INTEGER NOT NULL, collection TEXT NOT NULL,
      record_id TEXT NOT NULL, deleted INTEGER NOT NULL,
      PRIMARY KEY(household_id,revision,collection,record_id));
    CREATE TABLE IF NOT EXISTS sync_requests(
      household_id TEXT NOT NULL, user_id TEXT NOT NULL, request_id TEXT NOT NULL,
      payload_hash TEXT NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY(household_id,user_id,request_id));
    """)


def merge_records(current, operations):
    result = copy.deepcopy(current)
    allowed = {"entries", "accounts", "batches", "recurring"}
    for collection in allowed:
        result.setdefault(collection, [])
    for operation in operations:
        collection = operation.get("collection")
        before, after = operation.get("before"), operation.get("after")
        if collection in allowed:
            identifier = operation.get("id")
            rows = result.setdefault(collection, [])
            actual = next((row for row in rows if row["id"] == identifier), None)
            if actual == after:
                continue
            if actual != before:
                raise Conflict("同一条记录已被其他成员修改，请先核对：" + collection)
            if after is not None and (not isinstance(after, dict) or after.get("id") != identifier):
                raise ValueError("记录标识不一致")
            if actual is not None:
                rows.remove(actual)
            if after is not None:
                rows.append(copy.deepcopy(after))
        elif collection == "settings":
            key = operation.get("id")
            if key not in {"members", "taxonomy", "rules", "budgets", "preferences", "accountAliases", "merchantAliases", "schemaVersion"}:
                raise ValueError("不支持的设置字段")
            actual = result.get(key)
            if actual != before and actual != after:
                raise Conflict("家庭设置已变化，请先刷新：" + key)
            if after is None:
                result.pop(key, None)
            else:
                result[key] = copy.deepcopy(after)
        else:
            raise ValueError("不支持的数据集合")
    return result


def identity(source):
    if not source.get("external"):
        return None
    return encoded([source.get("source"), source.get("member"), (source.get("card") or source.get("accountId") or "") if source.get("source") == "招商银行信用卡" else "", source["external"], "refund" if source.get("sourceType", source.get("type")) == "refund" else "payment"])


def deduplicate(data):
    """Same stable channel identity is idempotent. Similar rows remain separate for review."""
    result = copy.deepcopy(data)
    seen, entries = {}, []
    for entry in result["entries"]:
        sources = [entry] + [{**entry, **link} for link in entry.get("linked", [])]
        matched = [seen[identity(source)] for source in sources if identity(source) in seen]
        if matched:
            target, matched_source = matched[0]
            if any(t[0]["id"] != target["id"] for t in matched):
                raise Conflict("来源记录关联了多笔交易，请先人工核对")
            if entry.get("sourceCents", entry.get("originalCents", entry["cents"])) != matched_source.get("sourceCents", matched_source.get("originalCents", matched_source["cents"])):
                raise Conflict("相同订单号的金额或方向发生变化")
            if len(sources) > 1:
                raise Conflict("来源关联已变化，请刷新后重新核对")
            continue
        entries.append(entry)
        for source in sources:
            key = identity(source)
            if key:
                seen[key] = (entry, source)
    result["entries"] = entries
    return result


def validate_links(data):
    entries = {row["id"]: row for row in data["entries"]}
    refunded = {}
    for entry in data["entries"]:
        if entry["status"] != "posted":
            continue
        if entry.get("currency", "CNY") != "CNY":
            raise ValueError("外币需换算成人民币后再入账")
        if entry.get("type") == "transfer" and entry.get("accountId") and entry.get("accountId") == entry.get("toAccountId"):
            raise ValueError("转入和转出账户相同")
        original_id = entry.get("refundOf")
        if entry["type"] == "refund" and original_id:
            original = entries.get(original_id)
            if not original or original["type"] != "expense" or original["status"] != "posted":
                raise ValueError("退款关联的原消费不存在")
            if original.get("currency", "CNY") != entry.get("currency", "CNY"):
                raise ValueError("退款与原消费币种不一致")
            refunded[original_id] = refunded.get(original_id, 0) + entry["cents"]
            if refunded[original_id] > original["cents"]:
                raise ValueError("累计退款超过原消费金额")


def persist(db, household_id, data, revision):
    validate_links(data)
    old_rows = {(r["collection"], r["id"]): r["data"] for r in db.execute(
        "SELECT collection,id,data FROM ledger_records WHERE household_id=?", (household_id,))}
    rows = {}
    for collection in ("entries", "accounts", "batches", "recurring"):
        rows.update({(collection, row["id"]): encoded(row) for row in data.get(collection, [])})
    rows.update({("settings", key): encoded(value) for key, value in data.items()
                 if key not in ("entries", "accounts", "batches", "recurring")})
    for key in old_rows.keys() | rows.keys():
        if old_rows.get(key) == rows.get(key):
            continue
        collection, identifier = key
        db.execute("INSERT OR REPLACE INTO ledger_changes VALUES(?,?,?,?,?)",
                   (household_id, revision, collection, identifier, int(key not in rows)))
        if key in rows:
            db.execute("INSERT OR REPLACE INTO ledger_records VALUES(?,?,?,?,?)",
                       (household_id, collection, identifier, rows[key], revision))
        else:
            db.execute("DELETE FROM ledger_records WHERE household_id=? AND collection=? AND id=?",
                       (household_id, collection, identifier))
    for table in ("source_records", "review_tasks", "account_postings"):
        db.execute("DELETE FROM " + table + " WHERE household_id=?", (household_id,))
    for entry in data["entries"]:
        for index, source in enumerate([entry] + [{**entry, **link} for link in entry.get("linked", [])]):
            key = identity(source) or encoded(["row", entry["id"], index])
            db.execute("INSERT OR IGNORE INTO source_records VALUES(?,?,?,?,?)",
                       (household_id, key, entry["id"], source.get("batch"), encoded(source)))
        if entry["status"] == "pending":
            reasons = entry.get("reviewReasons", []) or ["分类待确认"]
            if entry.get("duplicateReview"):
                reasons = ["疑似重复"] + reasons
            for reason in set(reasons):
                db.execute("INSERT OR REPLACE INTO review_tasks VALUES(?,?,?,?)",
                           (household_id, entry["id"], reason, encoded({"reason": reason})))
        if entry["status"] == "posted":
            postings = []
            if entry.get("accountId"):
                sign = 1 if entry["type"] in ("income", "refund") else -1
                postings.append((entry["accountId"], sign * entry["cents"]))
            if entry["type"] == "transfer" and entry.get("toAccountId"):
                postings.append((entry["toAccountId"], entry["cents"]))
            for account, amount in postings:
                db.execute("INSERT OR REPLACE INTO account_postings VALUES(?,?,?,?,?)",
                           (household_id, entry["id"], account, amount, entry.get("currency", "CNY")))
    db.execute("UPDATE households SET data=?,revision=? WHERE id=?", (encoded(data), revision, household_id))


def state_from_records(db, household_id):
    records = db.execute("SELECT collection,id,data FROM ledger_records WHERE household_id=? ORDER BY rowid",
                         (household_id,)).fetchall()
    if not records:
        return None
    result = {"entries": [], "accounts": [], "batches": [], "recurring": []}
    for row in records:
        value = json.loads(row["data"])
        if row["collection"] == "settings":
            result[row["id"]] = value
        else:
            result[row["collection"]].append(value)
    return result


def migrate(db):
    # Existing snapshots remain as recovery copies and preserve their revision.
    for row in db.execute("SELECT id,data,revision FROM households WHERE data IS NOT NULL").fetchall():
        exists = db.execute("SELECT 1 FROM ledger_records WHERE household_id=? LIMIT 1", (row["id"],)).fetchone()
        if not exists:
            data = json.loads(row["data"])
            # Historical foreign currency snapshots can stay pending on migration.
            for entry in data["entries"]:
                if entry.get("currency", "CNY") != "CNY":
                    entry["status"] = "pending"
            persist(db, row["id"], data, row["revision"])


def receipt(revision, committed_at=None):
    return encoded({"protocol": 2, "revision": revision, "committedAt": int(time.time()) if committed_at is None else committed_at})


def compact_receipts(db):
    """Preserve request identity forever; remove only legacy full response bodies.

    Call inside the startup migration transaction, after a deployment backup.
    There is deliberately no TTL that could make an old request executable again.
    """
    for row in db.execute("SELECT household_id,user_id,request_id,result FROM sync_requests"):
        old = json.loads(row["result"])
        if type(old.get("revision")) is not int or old["revision"] < 0:
            raise ValueError("Invalid idempotency receipt; refusing migration")
        if old.get("protocol") == 2 and "data" not in old:
            continue
        db.execute("UPDATE sync_requests SET result=? WHERE household_id=? AND user_id=? AND request_id=?",
                   (receipt(old["revision"], old.get("committedAt", 0)), row["household_id"], row["user_id"], row["request_id"]))
