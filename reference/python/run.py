"""
AISOP V1.0.0 — Load and inspect .aisop.json files.

Usage:
    python run.py                              # default: example.aisop.json
    python run.py my_flow.aisop.json           # custom flow
    python run.py --strict-sys-calls my_flow.aisop.json
    python run.py my_flow.aisop.json --prompt "hello"  # build prompt
    python run.py --test                       # run test suite

Prerequisites:
    Running this script from a source checkout requires no third-party packages.
"""

import io
import json
import subprocess
import sys
from pathlib import Path

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8")

from flow_runtime import load, get_metadata, get_tasks, get_functions, list_nodes, render_flow, build_prompt


def inspect_flow(path: str, *, strict_sys_calls=False):
    """Load and display flow information."""
    data = load(path, strict_sys_calls=strict_sys_calls)
    meta = get_metadata(data)

    print(f"{'='*50}")
    print(f"  {meta.get('name')} v{meta.get('version')}")
    print(f"  Protocol: {meta.get('protocol')}")
    print(f"  ID: {meta.get('id')}")
    if meta.get("summary"):
        print(f"  Summary: {meta['summary']}")
    print(f"{'='*50}\n")

    # List all tasks
    tasks = get_tasks(data)
    for task_name in tasks:
        print(f"Task: {task_name}")
        print(render_flow(data, task_name))
        print()

    # List functions
    funcs = get_functions(data)
    print(f"Functions ({len(funcs)}):")
    for name, body in funcs.items():
        steps = ", ".join(f"{k}: {v}" for k, v in body.items())
        print(f"  {name}: {steps}")


def show_prompt(path: str, user_input: str, *, strict_sys_calls=False):
    """Build and display the full prompt."""
    data = load(path, strict_sys_calls=strict_sys_calls)
    prompt = build_prompt(data, user_input)
    print(prompt)


# ── Entry point ──────────────────────────────────────────────

if __name__ == "__main__":
    args = sys.argv[1:]
    strict_sys_calls = args[:1] == ["--strict-sys-calls"]
    if strict_sys_calls:
        args = args[1:]

    prompt_index = args.index("--prompt") if "--prompt" in args else -1
    misplaced_strict_flag = any(
        arg == "--strict-sys-calls" and (prompt_index < 0 or index != prompt_index + 1)
        for index, arg in enumerate(args)
    )
    if strict_sys_calls or misplaced_strict_flag:
        max_args = prompt_index + 2 if prompt_index >= 0 else 1
        test_with_extras = len(args) > 1 and args[0] == "--test"
        has_empty_file = args[:1] == [""]
        if misplaced_strict_flag or prompt_index > 1 or len(args) > max_args or test_with_extras or has_empty_file:
            print("Usage: --strict-sys-calls [FILE] [--prompt [TEXT]] or --strict-sys-calls --test", file=sys.stderr)
            raise SystemExit(2)

    run_tests = args == ["--test"] if strict_sys_calls else "--test" in args
    if run_tests:
        suite = Path(__file__).resolve().with_name("test_all.py")
        raise SystemExit(subprocess.run([sys.executable, str(suite)]).returncode)

    example = "example.aisop.json"
    if strict_sys_calls:
        example = str(Path(__file__).resolve().with_name(example))
    if prompt_index >= 0:
        flow_path = args[0] if prompt_index > 0 else example
        user_input = args[prompt_index + 1] if prompt_index + 1 < len(args) else "hello"
        show_prompt(flow_path, user_input, strict_sys_calls=strict_sys_calls)
    else:
        flow_path = args[0] if args else example
        inspect_flow(flow_path, strict_sys_calls=strict_sys_calls)
