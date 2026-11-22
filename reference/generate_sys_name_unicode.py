"""Generate the shared Unicode 15.0.0 system-call name classification ranges."""
import argparse
from hashlib import sha256
from pathlib import Path
import unicodedata

UNICODE_VERSION = "15.0.0"
LETTER_OR_DECIMAL = 1
COMBINING_MARK = 2


def character_class(codepoint):
    category = unicodedata.category(chr(codepoint))
    if category.startswith("L") or category == "Nd":
        return LETTER_OR_DECIMAL
    if category in ("Mn", "Mc"):
        return COMBINING_MARK
    return 0


def intervals():
    """Yield nonempty inclusive ranges of constant classification."""
    first = 0
    previous = 0
    for codepoint in range(0x110001):
        current = character_class(codepoint) if codepoint < 0x110000 else 0
        if current != previous:
            if previous:
                yield first, codepoint - 1, previous
            first = codepoint
            previous = current


def render(ranges, tag, assignment, brackets):
    begin = f"{tag} BEGIN GENERATED SYS NAME UCD"
    end = f"{tag} END GENERATED SYS NAME UCD"
    left, right, closing = brackets
    lines = [begin, f"{tag} Unicode {UNICODE_VERSION}. Regenerate with reference/generate_sys_name_unicode.py.", assignment]
    rows = [f"{left}0x{first:X}, 0x{last:X}, {kind}{right}," for first, last, kind in ranges]
    for index in range(0, len(rows), 3):
        lines.append("    " + " ".join(rows[index:index + 3]))
    return begin, end, "\n".join((*lines, closing, end))


def replace_section(source, begin, end, block):
    if source.count(begin) != 1 or source.count(end) != 1:
        raise ValueError("Expected one generated Unicode table in each implementation")
    start = source.index(begin)
    stop = source.index(end, start) + len(end)
    return source[:start] + block + source[stop:]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="replace the embedded tables")
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    if unicodedata.unidata_version != UNICODE_VERSION:
        parser.error(f"requires Unicode {UNICODE_VERSION} data (use Python 3.12)")
    ranges = list(intervals())
    outputs = (
        ("reference/python/flow_runtime.py", "#", "_SYS_NAME_UCD_RANGES = (", ("(", ")", ")")),
        ("reference/javascript/flow_runtime.js", "//", "const SYS_NAME_UCD_RANGES = [", ("[", "]", "];")),
    )
    for relative, tag, assignment, brackets in outputs:
        path = args.repo / relative
        original = path.read_bytes().decode("utf-8")
        begin, end, replacement = render(ranges, tag, assignment, brackets)
        updated = replace_section(original, begin, end, replacement)
        if args.write:
            if original != updated:
                path.write_bytes(updated.encode("utf-8"))
        elif original != updated:
            parser.error(f"generated table differs: {relative}")
    canonical = "".join(f"{first}\t{last}\t{kind}\n" for first, last, kind in ranges)
    print(f"Unicode {UNICODE_VERSION}: {len(ranges)} ranges, SHA-256 {sha256(canonical.encode('ascii')).hexdigest()}")


if __name__ == "__main__":
    main()
