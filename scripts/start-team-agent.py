#!/usr/bin/env python3
"""Start one native Codex primary session with a project team role; no global writes."""
import argparse
import json
import os
from pathlib import Path
import shutil
import tomllib

ROOT = Path(__file__).resolve().parents[1]
LEADS = {
    "winston": "core_technology_lead",
    "wang": "frontend_ux_lead",
    "ke": "data_engineering_lead",
}


def command(owner, codex="codex", task="", read_only=False):
    role = tomllib.loads((ROOT / ".codex/agents" / (LEADS[owner] + ".toml")).read_text())
    # Pass a TOML string value as one argv element; never shell-interpolate instructions.
    instructions = json.dumps(role["developer_instructions"], ensure_ascii=False)
    args = [codex, "-C", str(ROOT), "-c", "developer_instructions=" + instructions]
    if read_only:
        args.extend(["--sandbox", "read-only"])
    args.append(f"我是 {owner.title()}。请担任 {role['name']}，遵守 AGENTS.md。"
                f"先检查当前基线和工作树。{task or '等待我的任务，不自行开始开发或访问外部服务。'}")
    return args


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("owner", choices=LEADS)
    parser.add_argument("--task", default="")
    parser.add_argument("--read-only", action="store_true")
    parser.add_argument("--dry-run", action="store_true", help="Validate local config without starting a model session")
    options = parser.parse_args()
    args = command(options.owner, task=options.task, read_only=options.read_only)
    if options.dry_run:
        print(json.dumps({"owner": options.owner, "primary_agent": LEADS[options.owner],
                          "cwd": str(ROOT), "read_only": options.read_only,
                          "max_children": 2, "model_session_started": False}, ensure_ascii=False))
        return
    binary = shutil.which("codex")
    if not binary:
        parser.error("Codex CLI is not on PATH. Open this repository in Codex and use docs/team-agents.md chat prompts.")
    args[0] = binary
    os.execv(binary, args)


if __name__ == "__main__":
    main()
