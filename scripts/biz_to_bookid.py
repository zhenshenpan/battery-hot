#!/usr/bin/env python3
"""
从公众号文章链接算出微信读书 bookId（MP_WXS_ 前缀），无需扫码登录。

原理：weread 的 bookId = "MP_WXS_" + base64解码(__biz)，
而 __biz 就写在任意一篇该号文章的分享链接或页面里。

用法:
  # 带 __biz 的长链接（不联网，秒出）
  python scripts/biz_to_bookid.py "https://mp.weixin.qq.com/s?__biz=MzA5...==&mid=..."

  # 短链接（会抓一次文章页抠 __biz）
  python scripts/biz_to_bookid.py "https://mp.weixin.qq.com/s/xxxxx"

  # 直接从文章页 HTML 文本里抠
  python scripts/biz_to_bookid.py --file article.html
"""
import sys
import re
import base64
import html
import urllib.request
import urllib.parse

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")


def extract_biz(text):
    patterns = [
        r'var\s+biz\s*=\s*["\']([A-Za-z0-9+/=]+)["\']',
        r'__biz=([A-Za-z0-9+/=%]+)',
    ]
    for p in patterns:
        m = re.search(p, text)
        if m:
            return urllib.parse.unquote(m.group(1))
    return None


def biz_to_bookid(biz):
    try:
        decoded = base64.b64decode(biz).decode("utf-8")
    except Exception:
        return None
    return f"MP_WXS_{decoded}" if re.fullmatch(r"\d+", decoded) else None


def extract_name(text):
    for p in [
        r'nickname\s*=\s*htmlDecode\(\s*["\']([^"\']+)["\']',
        r'id=["\']js_name["\'][^>]*>\s*([^<]+?)\s*<',
        r'property=["\']og:article:author["\'][^>]+content=["\']([^"\']+)',
    ]:
        m = re.search(p, text)
        if m:
            return html.unescape(m.group(1)).strip()
    return ""


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(1)
    if args[0] == "--file":
        with open(args[1], encoding="utf-8") as f:
            text = f.read()
    else:
        text = args[0]
        if not re.search(r"__biz=|var\s+biz\s*=", text) and re.match(r"https?://", text):
            req = urllib.request.Request(text, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=20) as resp:
                text = resp.read().decode("utf-8", errors="replace")

    biz = extract_biz(text)
    if not biz:
        print("未找到 __biz，请确认是一篇有效的公众号文章链接/页面")
        sys.exit(1)
    bid = biz_to_bookid(biz)
    if not bid:
        print(f"__biz 解码异常：{biz}")
        sys.exit(1)
    name = extract_name(text)
    print(f"__biz  : {biz}")
    print(f"bookId : {bid}")
    if name:
        print(f"公众号 : {name}")


if __name__ == "__main__":
    main()
