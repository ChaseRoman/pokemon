#!/usr/bin/env python3
"""Record the Pokémon name clips in audio/names/ (macOS only).

Clips are spoken by the free "Zoe (Premium)" voice. Download it once in
System Settings → Accessibility → Spoken Content → System Voice → Manage Voices.

By default each clip says the Pokémon's official English name. Zoe gets most
of them right; the ones she doesn't are listed in PHONETIC_CLIP_IDS and are
recorded from their phonetic spelling in data.js (PHONETIC_PRONUNCIATIONS),
with breaks only at its hyphens.

Usage (from the repo root):
  python3 tools/make_name_clips.py              # re-record the PHONETIC_CLIP_IDS clips
  python3 tools/make_name_clips.py 38 40        # re-record specific Pokémon
  python3 tools/make_name_clips.py --all        # re-record every clip (~4 min)

After re-recording, bump NAME_CLIP_VERSION in app.js so phones fetch the new clips.
"""

import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor

# Pokémon whose clip uses the phonetic spelling instead of the real name
PHONETIC_CLIP_IDS = {
    38,   # Ninetales  (NINE-tales)
    40,   # Wigglytuff (WIG-lee-tuff) — real name came out as "Wigglyduff"
    45,   # Vileplume  (VILE-ploom)
}

VOICE = 'Zoe (Premium)'
RATE = '135'            # words per minute; a little slower than Zoe's default
TAIL = ' [[slnc 350]]'  # short silence so the ending isn't clipped
MAX_ID = 1025

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, 'audio', 'names')


def load_phonetics():
    src = open(os.path.join(REPO, 'data.js'), encoding='utf-8').read()
    block = src[src.index('const PHONETIC_PRONUNCIATIONS = {'):]
    block = block[:block.index('\n};')]
    return {int(k): v for k, v in re.findall(r"(\d+):\s*['\"]([^'\"]+)['\"]", block)}


def official_name(pokemon_id):
    url = f'https://pokeapi.co/api/v2/pokemon-species/{pokemon_id}'
    req = urllib.request.Request(url, headers={'User-Agent': 'pokemon-name-clips'})  # default UA gets 403
    with urllib.request.urlopen(req) as resp:
        data = json.load(resp)
    return next(n['name'] for n in data['names'] if n['language']['name'] == 'en')


def real_name_text(name):
    """Official name made speakable: symbols and abbreviations spelled out."""
    t = name.replace('♀', ' female').replace('♂', ' male')
    t = re.sub(r'\bMr\. ', 'Mister ', t)
    t = re.sub(r'\bJr\.', 'Junior', t)
    t = t.replace('Type: Null', 'Type Null').replace('Porygon-Z', 'Porygon Z')
    return t.strip() + '.'


def phonetic_text(spelling):
    """'WIG-lee-tuff' -> 'Wig-lee-tuff.' (lowercase: capitals can be read as letters)."""
    t = spelling.lower()
    return t[0].upper() + t[1:] + '.'


def record(key, text, tmp_dir):
    aiff = os.path.join(tmp_dir, f'{key}.aiff')
    subprocess.run(['say', '-v', VOICE, '-r', RATE, '-o', aiff, '--', text + TAIL], check=True)
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac@22050', '-c', '1', '-b', '32000',
                    aiff, os.path.join(OUT_DIR, f'{key}.m4a')], check=True)
    return f'{key}: {text}'


def main(args):
    phonetics = load_phonetics()
    if '--all' in args:
        ids = list(range(1, MAX_ID + 1))
    elif args:
        ids = [int(a) for a in args]
    else:
        ids = sorted(PHONETIC_CLIP_IDS)

    def job(pokemon_id):
        if pokemon_id in PHONETIC_CLIP_IDS:
            text = phonetic_text(phonetics[pokemon_id])
        else:
            text = real_name_text(official_name(pokemon_id))
        return f'{pokemon_id:04d}', text

    with tempfile.TemporaryDirectory() as tmp_dir, ThreadPoolExecutor(6) as pool:
        jobs = list(pool.map(job, ids))
        if '--all' in args:
            jobs.append(('versus', 'versus.'))
        for line in pool.map(lambda j: record(j[0], j[1], tmp_dir), jobs):
            print(line)


if __name__ == '__main__':
    main(sys.argv[1:])
