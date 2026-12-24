#!/usr/bin/env python3
"""Print the file the app's updater reads (AppVersionChecker in SmartTube's SharedModules)."""
import json
import pathlib
import sys

from apply import read_version

HERE = pathlib.Path(__file__).resolve().parent


def notes(lang):
    lines = (HERE / 'release_notes' / (lang + '.md')).read_text(encoding='utf-8').splitlines()
    return [line[2:].strip() for line in lines if line.startswith('- ')]


version = read_version()
print(json.dumps({
    'package': {'downloadUrlList': [sys.argv[1]]},
    version['VERSION_NAME']: {
        'versionCode': int(version['VERSION_CODE']),
        'changelog': notes('en'),
        'changelog_ar': notes('ar'),
        'changelog_de': notes('de'),
    },
}, ensure_ascii=False, indent=2))
