# -*- coding: utf-8 -*-
"""轻量 HTTP 客户端：仅用标准库，避免依赖 requests / 受系统代理干扰。"""
import json
import ssl
import urllib.request
import urllib.parse
import urllib.error
import gzip
import zlib

UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')

_ctx = ssl.create_default_context()
_ctx.check_hostname = False
_ctx.verify_mode = ssl.CERT_NONE

# ProxyHandler({}) 显式禁用环境变量里的代理，避免失效代理导致全部请求失败
_opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({}),
    urllib.request.HTTPSHandler(context=_ctx)
)


def request(url, data=None, headers=None, timeout=25, encoding=None, retries=3):
    """返回 (status, text)。data 为 dict 时按表单编码 POST。
    网络偶发 reset 时自动重试（部分高校站点对连续请求有限速）。"""
    import time
    last = None
    for attempt in range(retries):
        try:
            return _request_once(url, data, headers, timeout, encoding)
        except Exception as e:
            last = e
            if attempt < retries - 1:
                time.sleep(1.2 * (attempt + 1))
    raise last


def _request_once(url, data=None, headers=None, timeout=25, encoding=None):
    body = None
    if data is not None:
        if isinstance(data, dict):
            body = urllib.parse.urlencode(data).encode('utf-8')
        elif isinstance(data, str):
            body = data.encode('utf-8')
        else:
            body = data

    req = urllib.request.Request(url, data=body)
    req.add_header('User-Agent', UA)
    req.add_header('Accept', '*/*')
    req.add_header('Accept-Language', 'zh-CN,zh;q=0.9')
    req.add_header('Accept-Encoding', 'gzip, deflate')
    if data is not None:
        req.add_header('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8')
    for k, v in (headers or {}).items():
        req.add_header(k, v)

    try:
        with _opener.open(req, timeout=timeout) as resp:
            raw = resp.read()
            enc = resp.headers.get('Content-Encoding', '')
            if 'gzip' in enc:
                raw = gzip.decompress(raw)
            elif 'deflate' in enc:
                try:
                    raw = zlib.decompress(raw)
                except zlib.error:
                    raw = zlib.decompress(raw, -zlib.MAX_WBITS)
            text = raw.decode(encoding or 'utf-8', errors='replace')
            return resp.status, text
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', errors='replace')


def get_json(url, data=None, headers=None, timeout=25):
    status, text = request(url, data, headers, timeout)
    try:
        return status, json.loads(text)
    except Exception:
        return status, None
