"""Replace only the hand rotation animation samples in the published master GLB."""
import json
from pathlib import Path
import struct


OUTPUT = Path(__file__).resolve().parent
BASELINE = OUTPUT.parent / "action-reference-02" / "character.glb"
GRIP_CLIPS = ("mount", "land", "broom")
ROTATION_BONES = ("Thumb", "Index", "Middle", "Ring", "Pinky", "Hand_",
                  "ForeArm_", "Knu_", "WristSupport", "ElbowSupport")


def read_glb(path):
    raw = path.read_bytes()
    magic, version, total = struct.unpack_from("<4sII", raw)
    if magic != b"glTF" or version != 2 or total != len(raw):
        raise ValueError(f"Invalid GLB header in {path}")
    size, label = struct.unpack_from("<I4s", raw, 12)
    if label != b"JSON" or raw[24+size:28+size] != b"BIN\x00":
        raise ValueError(f"Expected embedded GLB data in {path}")
    return json.loads(raw[20:20+size]), raw[28+size:]


def timed_channels(doc):
    return {
        action["name"]: {
            (doc["nodes"][channel["target"]["node"]]["name"], channel["target"]["path"]):
                (action, channel)
            for channel in action["channels"]
        }
        for action in doc["animations"]
    }


def append_accessor(output, output_bin, source, source_bin, index, retained_samples=None):
    accessor = dict(source["accessors"][index])
    view = dict(source["bufferViews"][accessor["bufferView"]])
    if view["buffer"] or "extensions" in view:
        raise ValueError("Expected an uncompressed animation buffer")
    first = view.get("byteOffset", 0)
    if retained_samples is not None:
        width = {"SCALAR": 4, "VEC4": 16}[accessor["type"]]
        if accessor["componentType"] != 5126 or view.get("byteStride", width) != width:
            raise ValueError("Expected densely packed float animation samples")
        origin = first + accessor.get("byteOffset", 0)
        data = b"".join(source_bin[origin+width*i:origin+width*(i+1)] for i in retained_samples)
        accessor["byteOffset"], accessor["count"] = 0, len(retained_samples)
        view["byteLength"] = len(data)
    else:
        data = source_bin[first:first+view["byteLength"]]
    padding = (-len(output_bin)) % 4
    output_bin.extend(b"\x00"*padding)
    view["byteOffset"] = len(output_bin)
    output_bin.extend(data)
    accessor["bufferView"] = len(output["bufferViews"])
    output["bufferViews"].append(view)
    output["accessors"].append(accessor)
    return len(output["accessors"]) - 1


def dense_sample_indices(doc, content, accessor_index, windows, duration):
    accessor = doc["accessors"][accessor_index]
    view = doc["bufferViews"][accessor["bufferView"]]
    first = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    packed = content[first:first+accessor["count"]*4]
    values = [row[0] for row in struct.iter_unpack("<f", packed)]
    return tuple(i for i, time in enumerate(values)
                 if not i or i == len(values)-1 or abs(time*96 - round(time*96)) < .0001
                 or any(low <= time/duration <= high for low, high in windows))


def copy_rotation_channels(model, tuned, old_bin, dense_bin):
    base_channels, dense_channels = timed_channels(model), timed_channels(tuned)
    copied = {}
    replaced = {}
    dense_windows = next((scene.get("extras", {}).get("broomDenseWindows") for scene in tuned["scenes"]
                          if "broomDenseWindows" in scene.get("extras", {})), None)
    windows = json.loads(dense_windows) if dense_windows else None
    indices_by_time = {}
    for clip in GRIP_CLIPS:
        names = []
        for (node, prop), (action, out_channel) in base_channels[clip].items():
            if prop != "rotation" or not node.startswith(ROTATION_BONES):
                continue
            dense_action, dense_channel = dense_channels[clip][node, prop]
            value = dense_action["samplers"][dense_channel["sampler"]]
            prior = action["samplers"][out_channel["sampler"]]
            span = model["accessors"][prior["input"]]["max"][0]
            new_span = tuned["accessors"][value["input"]]["max"][0]
            if abs(span-new_span) > 1e-6:
                raise ValueError(f"Timing mismatch {clip}/{node}: {span} vs {new_span}")
            sampler = {"interpolation": value.get("interpolation", "LINEAR")}
            selector = (clip, value["input"])
            if windows is not None and selector not in indices_by_time:
                indices_by_time[selector] = dense_sample_indices(tuned, dense_bin, value["input"],
                                                                  windows.get(clip, ()), new_span)
            retained = indices_by_time.get(selector)
            for key in ("input", "output"):
                cache_key = (value[key], selector)
                if cache_key not in copied:
                    copied[cache_key] = append_accessor(model, old_bin, tuned, dense_bin, value[key], retained)
                sampler[key] = copied[cache_key]
            out_channel["sampler"] = len(action["samplers"])
            action["samplers"].append(sampler)
            names.append(node)
        replaced[clip] = names
    return replaced


def pack_glb(doc, bin_blob):
    doc["buffers"][0]["byteLength"] = len(bin_blob)
    payload = json.dumps(doc, ensure_ascii=True, separators=(",", ":")).encode("ascii")
    payload += b" " * ((-len(payload)) % 4)
    bin_blob.extend(b"\x00"*((-len(bin_blob)) % 4))
    return (struct.pack("<4sII", b"glTF", 2, 28+len(payload)+len(bin_blob)) +
            struct.pack("<I4s", len(payload), b"JSON") + payload +
            struct.pack("<I4s", len(bin_blob), b"BIN\x00") + bin_blob)


def main():
    base, base_bin = read_glb(BASELINE)
    tuned, tuned_bin = read_glb(OUTPUT / "dense.glb")
    bin_blob = bytearray(base_bin)
    replaced = copy_rotation_channels(base, tuned, bin_blob, tuned_bin)
    for node in (*base["nodes"], *base["scenes"]):
        extras = node.get("extras", {})
        if extras.get("dayVisitorBroomProfile") == "reference-02":
            extras["dayVisitorBroomProfile"] = "reference-03"
    (OUTPUT / "character.glb").write_bytes(pack_glb(base, bin_blob))
    print({clip: len(names) for clip, names in replaced.items()})


if __name__ == "__main__":
    main()
