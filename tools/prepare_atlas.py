#!/usr/bin/env python3
"""Prepare a private campaign import from an existing Map B asset directory."""

import argparse
import json
import math
import re
import shutil
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path


SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)
LINE_LAYERS = {"roads", "rivers", "regional-borders", "kingdom-borders"}
TERRAIN_FILES = (
    "elevation.bin", "biomes.bin", "landforms.bin", "terrain.jpg", "relief.jpg",
    "contours.png", "landforms.png",
)
SVG_ELEMENTS = {"svg", "g", "path", "defs", "rect", "clipPath", "filter", "feGaussianBlur"}
SVG_ATTRIBUTES = {
    "x", "y", "width", "height", "viewBox", "preserveAspectRatio", "d", "opacity",
    "fill", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
    "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset", "filter", "stdDeviation",
    "clip-path", "clipPathUnits",
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"),
                               allow_nan=False) + "\n", encoding="utf-8")


def strip_svg_metadata(source, destination):
    """Keep only drawing instructions. Replace source IDs and local references together."""
    original = ET.parse(source).getroot()
    identifiers = {node.get("id"): f"g{i}" for i, node in enumerate(original.iter()) if node.get("id")}

    def clone(node):
        if not node.tag.startswith("{" + SVG + "}"):
            return None
        tag = node.tag.split("}", 1)[1]
        if tag in {"title", "desc", "metadata"}:
            return None
        if tag not in SVG_ELEMENTS:
            raise ValueError(f"Unrecognized drawing element {tag} in {source.name}")
        out = ET.Element(node.tag)
        for key, value in node.attrib.items():
            if key == "id":
                out.set(key, identifiers[value])
            if key not in SVG_ATTRIBUTES:
                continue
            if "url(" in value:
                match = re.fullmatch(r"url\(#([\w.-]+)\)", value)
                if not match or match[1] not in identifiers:
                    raise ValueError(f"Unexpected SVG reference in {source.name}")
                value = f"url(#{identifiers[match[1]]})"
            out.set(key, value)
        for child in node:
            cleaned = clone(child)
            if cleaned is not None:
                out.append(cleaned)
        return out

    ET.ElementTree(clone(original)).write(destination, encoding="utf-8", xml_declaration=True)


def site_category(entry):
    source_layer = entry["layer"]
    symbol = entry.get("symbol")
    if source_layer in {"kingdom-borders", "regional-borders"}:
        return "borders"
    if source_layer == "type-r":
        return "routes"
    if source_layer == "type-w" or symbol == "waterfall" or entry["kind"] == "Lakes, coasts and shores":
        return "waters"
    if source_layer in {"type-h", "type-t"} or symbol == "mountain":
        return "regions"
    if source_layer != "map-markers":
        raise ValueError(f"Unknown site layer {source_layer}")
    if symbol == "site":
        # Map B uses the same dot for villages and points of interest.
        landmark = re.search(r"\b(bridge|cave|waystone|lodge|camp|stone|rock|vale)\b",
                             entry["name"], re.IGNORECASE)
        return "sites" if landmark else "settlements"
    city_symbols = {"capital", "town", "independent", "large", "city-state", "undersea", "underdark"}
    return "settlements" if symbol in city_symbols else "sites"


def make_sites(entries, catalog):
    result = []
    ids = set()
    for entry in entries:
        if entry["id"] in ids:
            raise ValueError(f"Duplicate site ID {entry['id']}")
        ids.add(entry["id"])
        category = site_category(entry)
        point = [(v - o) / catalog["unitsPerMile"] for v, o in zip(entry["point"], catalog["origin"])]
        if len(point) != 2 or not all(math.isfinite(x) for x in point):
            raise ValueError(f"Invalid point for {entry['id']}")
        name = entry.get("periodName") or entry["name"]
        if entry.get("variant"):
            name += " · " + entry["variant"]
        result.append({"id": entry["id"], "category": category, "name": name,
                       "kind": entry["kind"], "symbol": entry.get("symbol") or category,
                       "point": point, "player_note": "", "revealed": False})
    return result


def symbol_key(source, target):
    # Only the reusable legend drawings are needed. Site placements carry DM names.
    defs = ET.parse(source).getroot().find(f"{{{SVG}}}defs")
    icons = [g for g in defs if g.get("id", "").startswith("sig-")]
    keys = [g.get("id")[4:] for g in icons]
    root = ET.Element(f"{{{SVG}}}svg", {"width": str(40 * len(keys)), "height": "40",
                                         "viewBox": f"0 0 {20 * len(keys)} 20"})
    for i, group in enumerate(icons):
        for item in group.iter():
            for key in list(item.attrib):
                if key.startswith("{") or key == "id":
                    del item.attrib[key]
        group.set("transform", f"translate({10 + 20*i} 10)")
        root.append(group)
    ET.ElementTree(root).write(target, encoding="utf-8")
    return {"file": target.name, "keys": keys}


def prepare(source, output):
    shared = output / "common"
    private = output / "dm"
    shared.mkdir()
    private.mkdir()
    catalog = read_json(source / "catalog.json")
    clean_catalog = {key: catalog[key] for key in ("origin", "size", "unitsPerMile")}
    clean_catalog["artwork"] = "artwork.webp"
    layers = []
    for layer in catalog["layers"]:
        if layer["id"] in LINE_LAYERS:
            filename = layer["id"] + ".svg"
            strip_svg_metadata(source / layer["file"], shared / filename)
            layers.append({"id": layer["id"], "title": layer["title"], "file": filename})
    if {layer["id"] for layer in layers} != LINE_LAYERS:
        raise ValueError("The four Map B line layers are required")
    clean_catalog["layers"] = layers
    if detail := catalog.get("artworkDetail"):
        clean_catalog["artworkDetail"] = {"file": "terrain-detail.svg", "bounds": detail["bounds"]}
        strip_svg_metadata(source / detail["file"], shared / "terrain-detail.svg")
    clean_catalog["symbolKey"] = symbol_key(source / "symbols.svg", shared / "symbol-key.svg")
    write_json(shared / "catalog.json", clean_catalog)
    shutil.copyfile(source / catalog["artwork"], shared / "artwork.webp")
    for filename in TERRAIN_FILES:
        shutil.copyfile(source / filename, shared / filename)

    model = read_json(source / "model.json")
    if not all(isinstance(value, (int, float)) for value in model.values()):
        raise ValueError("Unexpected terrain model metadata")
    write_json(shared / "model.json", model)
    for name, byte_width in (("biomes", 1), ("landforms", 1), ("elevation", 2)):
        if (shared / (name + ".bin")).stat().st_size != model["cols"] * model["rows"] * byte_width:
            raise ValueError(f"Invalid {name} terrain grid size")

    geo = read_json(source / "geography.json")
    geometry = [{k: feature[k] for k in ("kind", "points", "width") if k in feature}
                for feature in geo["features"]]
    write_json(shared / "geography.json", {"width": geo["width"], "height": geo["height"],
                                            "features": geometry})
    registration = read_json(source / "registration.json")
    write_json(shared / "registration.json", {k: registration[k] for k in ("pairs", "triangles")})
    shutil.copyfile(source / catalog["sheet"], private / "sheet.webp")
    shutil.copyfile(source / catalog["key"], private / "key.webp")
    for name in ("index.json", "geography.json"):
        shutil.copyfile(source / name, private / name)
    sites = make_sites(read_json(source / "index.json")["entries"], catalog)
    write_json(output / "sites.json", sites)
    return len(sites)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("map_b", type=Path, help="Map B source asset directory")
    args.add_argument("output", type=Path, help="New private output directory, outside the website")
    opts = args.parse_args()
    destination = opts.output.resolve()
    if destination.exists():
        args.error("Output already exists. Choose a new output directory.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as staging:
        pending = Path(staging) / "prepared"
        pending.mkdir()
        count = prepare(opts.map_b, pending)
        pending.rename(destination)
    print(f"Prepared {count} directory records and private map files in {destination}")


if __name__ == "__main__":
    main()
