#!/usr/bin/env python3
"""
从桌面端 LX Music 的 user_api.json 提取音源，生成移动端内置音源数据文件
`src/assets/builtinUserApis.ts`。

用法:
    python tools/builtin-sources/generate.py [--all] [--source PATH] [--out PATH]

默认只写入经过验证可用的音源（见 VERIFIED_GOOD_IDS）。
--all 则写入全部音源（不推荐，含已失效源）。

音源可用性验证方法见 tools/builtin-sources/README.md。
"""

import argparse
import base64
import io
import json
import os
import sys
import zlib

DEFAULT_SOURCE = os.path.expandvars(
    r"%APPDATA%\lx-music-desktop\LxDatas\user_api.json"
)
DEFAULT_OUT = os.path.join("src", "assets", "builtinUserApis.ts")

# 经过沙箱执行 + 域名连通性验证后确认可用的音源在 user_api.json 中的序号。
# 重新验证方法见 README.md；更新音源后应重新验证并调整此列表。
VERIFIED_GOOD_IDS = [
    6,   # monster🐱‍🐉
    7,   # 示例音源
    12,  # 肥猫不肥
    16,  # 小熊猫音源
    17,  # 野草🌾 v1（新版，走 npm registry）
    18,  # 野花🌷 v1（新版，走 npm registry）
    19,  # 至尊源
    20,  # 梓澄公益音源二代
    21,  # Free listen
]


def decode_script(raw: str) -> str:
    """桌面端脚本为 gz_ 前缀 + base64(zlib 压缩)。"""
    if raw.startswith("gz_"):
        return zlib.decompress(base64.b64decode(raw[3:])).decode("utf-8")
    return raw


def q(value) -> str:
    """JSON 安全转义为双引号字符串（生成文件已加 eslint 例外）。"""
    return json.dumps(str(value), ensure_ascii=False)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default=DEFAULT_SOURCE, help="桌面端 user_api.json 路径")
    parser.add_argument("--out", default=DEFAULT_OUT, help="输出 TS 文件路径")
    parser.add_argument("--all", action="store_true", help="包含全部音源（含失效）")
    args = parser.parse_args()

    if not os.path.exists(args.source):
        print(f"source not found: {args.source}", file=sys.stderr)
        return 1

    data = json.load(io.open(args.source, encoding="utf-8"))
    apis = data.get("userApis", [])
    selected = (
        list(enumerate(apis))
        if args.all
        else [(i, apis[i]) for i in VERIFIED_GOOD_IDS if i < len(apis)]
    )

    lines = [
        "/* eslint-disable @typescript-eslint/quotes -- generated file, JSON-safe double quotes */",
        "/**",
        " * 内置自定义音源（由 tools/builtin-sources/generate.py 生成，请勿手动编辑）。",
        " * 脚本为 gz 压缩后的 base64，运行时由 src/utils/builtinUserApi.ts 用 pako 解压写入存储。",
        " * 仅包含经过可用性验证的音源；验证与更新方法见 tools/builtin-sources/README.md。",
        " */",
        "export interface BuiltinUserApi {",
        "  id: string",
        "  name: string",
        "  description: string",
        "  author: string",
        "  homepage: string",
        "  version: string",
        "  allowShowUpdateAlert: boolean",
        "  script: string // base64 of zlib-compressed script (gz_ prefix removed)",
        "}",
        "",
        "export const builtinUserApis: BuiltinUserApi[] = [",
    ]
    for idx, api in selected:
        script = decode_script(api.get("script", ""))
        b64 = base64.b64encode(zlib.compress(script.encode("utf-8"))).decode("ascii")
        lines += [
            "  {",
            f"    id: 'builtin_{idx:02d}',",
            f"    name: {q(api.get('name', ''))},",
            f"    description: {q(api.get('description', ''))},",
            f"    author: {q(api.get('author', ''))},",
            f"    homepage: {q(api.get('homepage', ''))},",
            f"    version: {q(api.get('version', ''))},",
            "    allowShowUpdateAlert: true,",
            f"    script: {q(b64)},",
            "  },",
        ]
    lines.append("]")

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    io.open(args.out, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"wrote {len(selected)} sources to {args.out} ({os.path.getsize(args.out)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
