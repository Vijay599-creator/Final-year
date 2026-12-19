"""Canonicalize one redundant MySQL column character-set spelling.

Only DDL char/varchar/text/enum/set column definitions with explicit utf8mb4 and a
utf8mb4 collation are affected. Values, other character sets, defaults,
keys, statements and the original dump used for restoration are untouched.
"""
import re
import sys

ENUM_VALUE = rb"'(?:[^'\\]|\\.|'')*'"
ENUM_SET = rb"(?:enum|set)\(" + ENUM_VALUE + rb"(?:,\s*" + ENUM_VALUE + rb")*\)"

REDUNDANT = re.compile(
    rb"^(\s*\x60[^\x60]+\x60\s+(?:char\(\d+\)|varchar\(\d+\)|(?:tiny|medium|long)?text|" + ENUM_SET + rb")\s+)"
    rb"CHARACTER SET utf8mb4\s+(?=COLLATE utf8mb4_[a-z0-9_]+\b)",
    flags=re.IGNORECASE,
)


def normalize(line):
    return REDUNDANT.sub(rb"\1", line, count=1)


if __name__ == "__main__":
    with open(sys.argv[1], "rb") as source:
        for line in source:
            sys.stdout.buffer.write(normalize(line))
