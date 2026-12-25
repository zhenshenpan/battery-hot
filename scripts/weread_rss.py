#!/usr/bin/env python3
"""
从微信读书 Web 接口抓取已订阅公众号的最新文章，生成标准 RSS 2.0。
纯 Python 标准库，零第三方依赖，适合 GitHub Actions 定时运行。

用法:
  export WEREAD_COOKIE="wr_vid=...; wr_skey=...; wr_rt=..."
  python scripts/weread_rss.py

产出 (默认 data/feeds/):
  all.xml          三个号合并的标准 RSS
  <bookId>.xml     每个号单独一个 RSS
  state.json       已见过的 reviewId，用于去重

接入 battery-hot:
  GitHub Pages 会直接把 data/feeds/all.xml 暴露成公网 RSS:
  https://<用户名>.github.io/battery-hot/data/feeds/all.xml
  你的 collect.py 像解析普通 RSS 一样读 <item> title/link/pubDate/description 即可。
"""
import json
import os
import re
import sys
import time
import html
import urllib.request
import urllib.error
from datetime import datetime, timezone, timedelta
from email.utils import format_datetime

BASE = "https://weread.qq.com"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
CST = timezone(timedelta(hours=8))

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "config.json")
OUT_DIR = os.path.join(ROOT, "data", "feeds")
STATE_FILE = os.path.join(OUT_DIR, "state.json")


def log(msg):
    print(f"[weread_rss] {msg}", flush=True)


def load_config():
    with open(CONFIG, encoding="utf-8") as f:
        return json.load(f)


def http_get(path, cookie, referer=None, timeout=20):
    """带浏览器请求头发起 GET，返回文本。失败抛异常。"""
    url = path if path.startswith("http") else BASE + path
    headers = {
        "Cookie": cookie,
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Referer": referer or (BASE + "/"),
    }
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def short_token_to_url(original_id):
    """22 字符短 token 直接拼微信原文直链；WR 长标识返回空串。"""
    if isinstance(original_id, str) and len(original_id) == 22 and all(
            c.isalnum() or c in "~_-" for c in original_id):
        return "https://mp.weixin.qq.com/s/" + original_id.replace("~", "_")
    return ""


def review_id_to_url(review_id):
    """从 reviewId 尾部提取文章短 token：MP_WXS_<数字>_<token>。"""
    m = re.search(r"^MP_WXS_\d+_([A-Za-z0-9~_-]{22})$", review_id or "")
    return short_token_to_url(m.group(1)) if m else ""


def enrich_from_article(url, timeout=25):
    """抓公开微信原文页（无需登录），补全真实标题/摘要/发布时间。

    微信文章页对公开访问返回完整 HTML，含：
      var msg_title / og:title, var msg_desc / og:description,
      create_time: '<unix秒>' 或 'YYYY-MM-DD HH:MM'
    返回 dict，失败返回空 dict。
    """
    if not url or "mp.weixin.qq.com" not in url:
        return {}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
    except Exception as e:
        log(f"  原文页抓取失败 {url}: {e}")
        return {}

    def find(*patterns):
        for p in patterns:
            m = re.search(p, raw)
            if m:
                return html.unescape(m.group(1)).strip()
        return ""

    title = find(r'var msg_title\s*=\s*htmlDecode\("([^"]+)"',
                 r'property="og:title"\s+content="([^"]+)"')
    digest = find(r'var msg_desc\s*=\s*htmlDecode\("([^"]*)"',
                  r'property="og:description"\s+content="([^"]*)"')
    ct = find(r"create_time:\s*'([^']+)'", r'var ct\s*=\s*"(\d+)"')
    pub_ts = 0
    if ct:
        if ct.isdigit():
            pub_ts = int(ct)
        else:
            try:
                pub_ts = int(datetime.strptime(ct, "%Y-%m-%d %H:%M")
                             .replace(tzinfo=CST).timestamp())
            except Exception:
                pass
    return {"title": title, "digest": digest, "publish_ts": pub_ts}


def parse_articles(payload):
    """解析 /web/mp/articles 返回，返回文章 dict 列表。"""
    items = []
    for grp in payload.get("reviews") or []:
        for sub in grp.get("subReviews") or []:
            r = sub.get("review") or {}
            mi = r.get("mpInfo") or {}
            title = mi.get("title") or ""
            if not title:
                continue
            rid = r.get("reviewId") or ""
            ts = r.get("createTime") or grp.get("createTime") or 0
            items.append({
                "review_id": rid,
                "title": title,
                "url": short_token_to_url(mi.get("originalId")),
                "publish_ts": int(ts),
                "digest": (mi.get("digest") or "").strip(),
            })
    items.sort(key=lambda x: x["publish_ts"], reverse=True)
    return items


def fetch_articles_via_list(book_id, cookie, cfg):
    """主路径：/web/mp/articles 可翻页拿多篇。需要阅读器页上下文。"""
    referer = f"{BASE}/web/mp/reader/{cfg.get('reader_hash', '')}"
    raw = http_get(f"/web/mp/articles?bookId={book_id}&offset=0", cookie, referer=referer)
    data = json.loads(raw)
    if data.get("errCode"):
        raise RuntimeError(f"/web/mp/articles errCode={data['errCode']}")
    return parse_articles(data)


def fetch_articles_via_cover(book_id, cookie, cfg):
    """兜底路径：/api/mp/cover 只返回该号最新一篇。"""
    raw = http_get(f"/api/mp/cover?bookId={book_id}", cookie)
    data = json.loads(raw)
    if data.get("errCode"):
        raise RuntimeError(f"/api/mp/cover errCode={data['errCode']}")
    # 兼容不同版本返回结构
    review = data.get("review") or data.get("data") or {}
    mi = review.get("mpInfo") or data.get("mpInfo") or {}
    title = mi.get("title") or data.get("title") or ""
    if not title:
        return []
    rid = review.get("reviewId") or data.get("reviewId") or ""
    ts = review.get("createTime") or data.get("createTime") or int(time.time())
    url = short_token_to_url(mi.get("originalId") or data.get("originalId")) or review_id_to_url(rid)
    return [{
        "review_id": rid,
        "title": title,
        "url": url,
        "publish_ts": int(ts) if ts and ts > 1000000000 else 0,
        "digest": (mi.get("digest") or data.get("digest") or "").strip(),
    }]


def fetch_digest(review_id, cookie, cfg):
    """可选：调 /web/mp/content 抓正文前 N 字作为摘要。默认关闭以省请求。"""
    if not cfg.get("fetch_digest") or not review_id:
        return ""
    try:
        referer = f"{BASE}/web/mp/reader/{cfg.get('reader_hash', '')}"
        raw = http_get(f"/web/mp/content?reviewId={review_id}", cookie, referer=referer)
        # 从 og:description 或 #js_content 后取纯文本
        import re
        m = re.search(r'<meta[^>]+property=["\']og:description["\'][^>]+content=["\']([^"\']+)', raw)
        if m:
            return html.unescape(m.group(1)).strip()[:cfg.get("digest_len", 200)]
        m = re.search(r'id=["\']js_content["\'][^>]*>(.*?)</div>', raw, re.S)
        if m:
            text = re.sub(r"<[^>]+>", "", m.group(1))
            return html.unescape(text).strip()[:cfg.get("digest_len", 200)]
    except Exception as e:
        log(f"摘要抓取失败 {review_id}: {e}")
    return ""


def rfc2822(ts):
    return format_datetime(datetime.fromtimestamp(ts, CST))


def build_rss(title, link, description, items):
    """生成标准 RSS 2.0 XML。"""
    def esc(s):
        return html.escape(str(s or ""), quote=True)
    chunks = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0"><channel>',
        f"<title>{esc(title)}</title>",
        f"<link>{esc(link)}</link>",
        f"<description>{esc(description)}</description>",
        "<language>zh-CN</language>",
    ]
    for it in items:
        pub = rfc2822(it["publish_ts"])
        desc = it.get("digest") or it["title"]
        guid = it.get("url") or it.get("review_id")
        chunks.append(
            "<item>"
            f"<title>{esc(it['title'])}</title>"
            f"<link>{esc(it['url'] or link)}</link>"
            f"<guid isPermaLink=\"{'true' if it['url'] else 'false'}\">{esc(guid)}</guid>"
            f"<pubDate>{esc(pub)}</pubDate>"
            f"<description>{esc(desc)}</description>"
            "</item>"
        )
    chunks.append("</channel></rss>")
    return "\n".join(chunks)


def main():
    cookie = os.environ.get("WEREAD_COOKIE", "").strip()
    if not cookie:
        log("缺少环境变量 WEREAD_COOKIE，请先在 Actions Secrets 配置")
        sys.exit(1)

    cfg = load_config()
    feeds = [f for f in cfg.get("feeds", []) if f.get("bookId")]
    if not feeds:
        log("config.json 中没有可用的 bookId，请先用 scripts/biz_to_bookid.py 算出后填入")
        sys.exit(1)

    os.makedirs(OUT_DIR, exist_ok=True)
    state = {}
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, encoding="utf-8") as f:
                state = json.load(f)
        except Exception:
            state = {}

    all_items = []
    fatal = 0
    for feed in feeds:
        bid = feed["bookId"]
        name = feed.get("name", bid)
        log(f"抓取 {name} ({bid}) ...")
        items = []
        mode = ""
        try:
            items = fetch_articles_via_list(bid, cookie, cfg)
            mode = "list"
        except Exception as e1:
            log(f"  list 路径失败({e1})，尝试 cover 兜底")
            try:
                items = fetch_articles_via_cover(bid, cookie, cfg)
                mode = "cover"
            except Exception as e2:
                log(f"  cover 也失败({e2})；{name} 本次跳过，保留旧 feed")
                fatal += 1

        # 增量去重 + 从公开原文页补全真实标题/摘要/发布时间
        seen = set(state.get(bid, []))
        new_items = []
        for it in items:
            key = it["review_id"] or it["url"] or it["title"]
            if key in seen:
                continue
            seen.add(key)
            if not it.get("url"):
                it["url"] = review_id_to_url(it.get("review_id", ""))
            if cfg.get("enrich_from_article", True) and it.get("url"):
                info = enrich_from_article(it["url"])
                it["title"] = info.get("title") or it["title"]
                it["digest"] = info.get("digest") or it.get("digest") or ""
                if info.get("publish_ts"):
                    it["publish_ts"] = info["publish_ts"]
            elif cfg.get("fetch_digest"):
                it["digest"] = it.get("digest") or fetch_digest(it["review_id"], cookie, cfg)
            new_items.append(it)
        log(f"  模式={mode or 'none'} 抓到 {len(items)} 篇，新增 {len(new_items)} 篇")
        state[bid] = sorted(seen)[-500:]  # 控制 state 体积
        all_items.extend(new_items)

        # 单号 feed：新文章 + 保留旧 xml 里的历史文章
        single_path = os.path.join(OUT_DIR, f"{bid}.xml")
        existing = []
        if os.path.exists(single_path):
            existing = parse_existing_rss(single_path)
        merged = merge_articles(new_items + existing, cfg.get("max_items", 30))
        with open(single_path, "w", encoding="utf-8") as f:
            f.write(build_rss(name, f"{BASE}/", f"{name} · 微信读书 RSS", merged))

    # 合并 feed
    all_items.sort(key=lambda x: x["publish_ts"], reverse=True)
    all_path = os.path.join(OUT_DIR, "all.xml")
    existing_all = parse_existing_rss(all_path)
    merged_all = merge_articles(all_items + existing_all, cfg.get("max_items_all", 60))
    with open(all_path, "w", encoding="utf-8") as f:
        f.write(build_rss(cfg.get("feed_title", "电池行业公众号聚合"), BASE + "/",
                          cfg.get("feed_description", "广东电池 / 电池中国 / 科学电池网"), merged_all))

    with open(STATE_FILE, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)

    log(f"完成：all.xml 共 {len(merged_all)} 篇；失败信源 {fatal} 个")
    # 并非所有号失败时，正常退出以保证旧 feed 保留、不阻断主流程
    if fatal == len(feeds):
        sys.exit(2)


def parse_existing_rss(path):
    """简单读回旧 xml 的 item，避免失败时丢历史。"""
    import re
    out = []
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read()
        for block in re.findall(r"<item>(.*?)</item>", raw, re.S):
            def pick(tag):
                m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", block, re.S)
                return html.unescape(m.group(1)) if m else ""
            pub = pick("pubDate")
            ts = 0
            if pub:
                try:
                    from email.utils import parsedate_to_datetime
                    ts = int(parsedate_to_datetime(pub).timestamp())
                except Exception:
                    pass
            url = pick("link")
            out.append({
                "review_id": pick("guid"),
                "title": pick("title"),
                "url": url,
                "publish_ts": ts,
                "digest": pick("description"),
            })
    except Exception as e:
        log(f"读取旧 feed 失败 {path}: {e}")
    return out


def merge_articles(items, limit):
    """按 url/guid/title 去重，按时间倒序，截断。"""
    seen = set()
    out = []
    for it in sorted(items, key=lambda x: x.get("publish_ts", 0), reverse=True):
        key = it.get("url") or it.get("review_id") or it.get("title")
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(it)
        if limit and len(out) >= limit:
            break
    return out


if __name__ == "__main__":
    main()
