"""Headless relay parity check: a client without the race builds the same race as one that parsed it.

For every race the installed game ships (plus a few custom tracks made up here), build the race twice: once
from the local parse, once from the issuer's relayed definition after a real JSON encode and decode, and run
race/start.lua M.prepare on both over a matrix of race starts. Every field of both results is compared, with
a named numeric tolerance. See README.md for what is real, what is stubbed and what a failure means.

usage: py check.py [--race <id substring>] [--verbose]
"""

import argparse
import fnmatch
import json
import os
import re
import sys
import time
import zipfile
from pathlib import Path

import lupa.luajit21 as luajit

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GAME = Path(os.environ.get("BEAMNG_DIR", r"C:\Program Files (x86)\Steam\steamapps\common\BeamNG.drive"))

TRAILING_COMMA = re.compile(r",(\s*[\]}])")
LINE_COMMENT = re.compile(r"^\s*//.*$", re.MULTILINE)
SCENE_BLOCK = re.compile(r"new\s+(BeamNGWaypoint|SpawnSphere)\(([^)]+)\)\s*\{(.*?)\n\s*\};", re.DOTALL)
TORQUE_FIELD = re.compile(r'^\s*(\w+)\s*=\s*"([^"]*)";', re.MULTILINE)
SCENE_CLASSES = ("BeamNGWaypoint", "SpawnSphere")


class Vfs:
    """The game's virtual filesystem as far as the race code reads it: the unpacked mission tree on disk and
    the level zips under content/levels. Paths are VFS paths ("/gameplay/missions/...", "/levels/<map>/...");
    lookups ignore case like the game's."""

    def __init__(self, game):
        self.files = {}  # lower-case vfs path -> (canonical vfs path, opener)
        self.zips = []
        missions = game / "gameplay" / "missions"
        for path in missions.rglob("*"):
            if path.is_file():
                vfs = "/gameplay/missions/" + path.relative_to(missions).as_posix()
                self.files[vfs.lower()] = (vfs, ("disk", path))
        for zpath in sorted((game / "content" / "levels").glob("*.zip")):
            archive = zipfile.ZipFile(zpath)
            self.zips.append(archive)
            for name in archive.namelist():
                if name.startswith("levels/") and not name.endswith("/"):
                    self.files[("/" + name).lower()] = ("/" + name, ("zip", archive, name))
        self.find_cache = {}

    @staticmethod
    def normal(path):
        path = str(path).replace("\\", "/")
        return ("/" + path.lstrip("/")).lower()

    def exists(self, path):
        return self.normal(path) in self.files

    def read_bytes(self, path):
        entry = self.files.get(self.normal(path))
        if not entry:
            return None
        source = entry[1]
        if source[0] == "disk":
            return source[1].read_bytes()
        return source[1].read(source[2])

    def read(self, path):
        data = self.read_bytes(path)
        return None if data is None else data.decode("utf-8", "replace")

    def find(self, root, pattern, depth):
        """FS:findFiles: files under `root` whose name matches `pattern`, at most `depth` folders deep
        (-1: any depth), sorted."""
        key = (self.normal(root), pattern, depth)
        if key in self.find_cache:
            return self.find_cache[key]
        prefix = key[0] if key[0].endswith("/") else key[0] + "/"
        found = []
        for lower, (vfs, _source) in self.files.items():
            if not lower.startswith(prefix):
                continue
            rest = lower[len(prefix):]
            if depth >= 0 and rest.count("/") > depth:
                continue
            if fnmatch.fnmatchcase(vfs.rsplit("/", 1)[1].lower(), pattern.lower()):
                found.append(vfs)
        found.sort()
        self.find_cache[key] = found
        return found


def scene_item_from_json(item):
    return {
        "pos": item.get("position", [0, 0, 0]),
        "scale": item.get("scale", [1, 1, 1]),
        "rot": item.get("rotationMatrix", [1, 0, 0, 0, 1, 0, 0, 0, 1]),
        "directional": item.get("directionalWaypoint") in (True, 1, "1"),
    }


def scene_item_from_torque(fields):
    def numbers(key, default):
        return [float(v) for v in fields.get(key, default).split()]

    return {
        "pos": numbers("position", "0 0 0"),
        "scale": numbers("scale", "1 1 1"),
        "rot": numbers("rotationMatrix", "1 0 0 0 1 0 0 0 1"),
        "directional": fields.get("directionalWaypoint") == "1",
    }


def scene_items_of_jsonl(text, classes):
    items = {}
    for line in text.splitlines():
        if not any(cls in line for cls in classes):
            continue
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if item.get("class") in classes and item.get("name"):
            items[item["name"]] = scene_item_from_json(item)
    return items


class Scene:
    """What a legacy quickrace parse finds in the live scene (gameplay/race/path.lua fromTrack): the level's own
    waypoints (main/**/items.level.json, loaded with the level) and the objects of the prefabs fromTrack spawns
    (the track prefab carries its spawn spheres and often its waypoints). Built from the game's own files."""

    def __init__(self, vfs):
        self.vfs = vfs
        self.levels = {}
        self.prefabs = {}

    def level_objects(self, level):
        if level not in self.levels:
            objects = {}
            for path in self.vfs.find("/levels/" + level + "/main/", "items.level.json", -1):
                objects.update(scene_items_of_jsonl(self.vfs.read(path) or "", ("BeamNGWaypoint",)))
            self.levels[level] = objects
        return self.levels[level]

    def prefab_objects(self, path):
        """The waypoints and spawn spheres a spawned prefab brings into the scene."""
        if path not in self.prefabs:
            text = self.vfs.read(path) or ""
            if path.endswith(".prefab.json"):
                objects = scene_items_of_jsonl(text, SCENE_CLASSES)
            else:
                objects = {name.strip(): scene_item_from_torque(dict(TORQUE_FIELD.findall(body)))
                           for _cls, name, body in SCENE_BLOCK.findall(text)}
            self.prefabs[path] = objects
        return self.prefabs[path]


def lenient_json(text):
    """BeamNG reads its data files with an SJSON reader (trailing commas, comments). Exact numbers first,
    the leniency only where the strict reader refuses."""
    try:
        return json.loads(text)
    except ValueError:
        pass
    try:
        return json.loads(TRAILING_COMMA.sub(r"\1", LINE_COMMENT.sub("", text)))
    except ValueError:
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--race", help="only races whose id contains this text")
    parser.add_argument("--verbose", action="store_true", help="print every difference, not the first per race")
    args = parser.parse_args()

    if not (GAME / "lua" / "common" / "mathlib.lua").exists():
        sys.exit("BeamNG.drive not found at %s (set BEAMNG_DIR)" % GAME)

    started = time.time()
    vfs = Vfs(GAME)
    scene = Scene(vfs)
    lua = luajit.LuaRuntime(unpack_returned_tuples=True)

    def to_lua(value):
        return lua.table_from(value, recursive=True) if isinstance(value, (dict, list)) else value

    def decode_strict(text):
        return to_lua(json.loads(text))

    def decode_file(text):
        value = lenient_json(text)
        return to_lua(value) if value is not None else None

    def level_object(level, name):
        item = scene.level_objects(level).get(name) if level else None
        return to_lua(item) if item else None

    def prefab_objects(path):
        return to_lua(scene.prefab_objects(Vfs.normal(path)))

    g = lua.globals()
    g.GAME = GAME.as_posix()
    g.REPO = REPO.as_posix()
    g.HARNESS = HERE.as_posix()
    g.py_find = lambda root, pattern, depth: lua.table_from(vfs.find(root, pattern, int(depth)))
    g.py_exists = vfs.exists
    g.py_read = vfs.read
    g.py_decode = decode_strict
    g.py_decode_file = decode_file
    g.py_level_object = level_object
    g.py_prefab_objects = prefab_objects
    lua.execute("dofile(HARNESS .. '/env.lua')")
    lua.execute("dofile(HARNESS .. '/parity.lua')")

    text, ok = lua.eval("P.run")(args.race or "", bool(args.verbose))
    print(text)
    print("checked in %.0f s" % (time.time() - started))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
