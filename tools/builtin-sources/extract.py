#!/usr/bin/env python3
"""
把桌面端 user_api.json 里的全部音源解压为明文 .js，并生成 verify.mjs 需要的
manifest.json，供沙箱验证使用。

用法:
    python tools/builtin-sources/extract.py [--source PATH] [--out DIR]

默认输出目录为系统临时目录下的 lx_scripts_test。
"""

import argparse
import base64
import io
import json
import os
import re
import sys
import zlib

DEFAULT_SOURCE = os.path.expandvars(
    r"%APPDATA%\lx-music-desktop\LxDatas\user_api.json"
)


def decode_script(raw: str) -> str:
    if raw.startswith("gz_"):
        return zlib.decompress(base64.b64decode(raw[3:])).decode("utf-8")
    return raw


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default=DEFAULT_SOURCE)
    parser.add_argument("--out", default=os.path.join(
        os.environ.get("TEMP") or os.environ.get("TMP") or "/tmp", "lx_scripts_test"
    ))
    args = parser.parse_args()

    if not os.path.exists(args.source):
        print(f"source not found: {args.source}", file=sys.stderr)
        return 1

    data = json.load(io.open(args.source, encoding="utf-8"))
    apis = data.get("userApis", [])
    os.makedirs(args.out, exist_ok=True)
    manifest = []
    for i, api in enumerate(apis):
        script = decode_script(api.get("script", ""))
        io.open(os.path.join(args.out, f"src_{i:02d}.js"), "w", encoding="utf-8").write(script)
        hosts = sorted(set(re.findall(r"https?://([^/:\s'\"`)）】]+)", script)))
        manifest.append({
            "i": i,
            "name": api.get("name", ""),
            "version": api.get("version", ""),
            "hosts": hosts,
        })
    io.open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8").write(
        json.dumps(manifest, ensure_ascii=False, indent=2)
    )
    print(f"extracted {len(apis)} scripts to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
