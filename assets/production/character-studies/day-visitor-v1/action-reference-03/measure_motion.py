"""Compare exported hand rotations to the unmodified source choreography."""
import argparse
import bisect
import json
import math
import struct

from merge_hand_channels import GRIP_CLIPS, BASELINE, OUTPUT, ROTATION_BONES, read_glb, timed_channels


def samples(doc, content, clip, node):
    action, channel = timed_channels(doc)[clip][node, "rotation"]
    sampler = action["samplers"][channel["sampler"]]
    values = []
    for key, size in (("input", 1), ("output", 4)):
        data = doc["accessors"][sampler[key]]
        assert data["componentType"] == 5126
        view = doc["bufferViews"][data["bufferView"]]
        start = view.get("byteOffset", 0) + data.get("byteOffset", 0)
        unpack = struct.iter_unpack("<" + "f"*size, content[start:start+data["count"]*size*4])
        values.append([row[0] if size == 1 else row for row in unpack])
    return values


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


def normalized(a):
    size = math.sqrt(dot(a, a))
    return tuple(x/size for x in a)


def quaternion_product(q, r):
    x, y, z, w = q
    a, b, c, d = r
    return (w*a + x*d + y*c - z*b, w*b - x*c + y*d + z*a, w*c + x*b - y*a + z*d,
            w*d - x*a - y*b - z*c)


def angle(a, b):
    return math.degrees(2 * math.acos(min(1., abs(dot(normalized(a), normalized(b))))))


def slerp(q1, q2, fraction):
    direction = dot(q1, q2)
    if direction < 0:
        q2 = tuple(-v for v in q2)
        direction = -direction
    if direction > .9998:
        return normalized(tuple(a+(b-a)*fraction for a, b in zip(q1, q2)))
    turn = math.acos(direction)
    w = math.sin((1-fraction)*turn) / math.sin(turn)
    z = math.sin(fraction*turn) / math.sin(turn)
    return tuple(w*a+z*b for a, b in zip(q1, q2))


def sample(times, values, at):
    index = bisect.bisect_right(times, at) - 1
    if index < 0:
        return values[0]
    if index + 1 == len(times):
        return values[index]
    return slerp(normalized(values[index]), normalized(values[index+1]),
                 (at-times[index])/(times[index+1]-times[index]))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rate", type=int, default=96)
    rate = parser.parse_args().rate
    baseline, original_bin = read_glb(BASELINE)
    candidate, candidate_bin = read_glb(OUTPUT/"character.glb")
    actual = timed_channels(candidate)
    summary = {}
    for clip in GRIP_CLIPS:
        summary[clip] = {}
        for name, path in actual[clip]:
            if path != "rotation" or not name.startswith(ROTATION_BONES):
                continue
            before_time, before_q = samples(baseline, original_bin, clip, name)
            after_time, after_q = samples(candidate, candidate_bin, clip, name)
            end = max(before_time[-1], after_time[-1])
            original, adjusted, correction = [], [], []
            for i in range(round(rate*end)+1):
                at = i/rate
                baseline_q = sample(before_time, before_q, at)
                tuned_q = sample(after_time, after_q, at)
                bx, by, bz, bw = baseline_q
                original.append(baseline_q)
                adjusted.append(tuned_q)
                correction.append(quaternion_product((-bx, -by, -bz, bw), tuned_q))
            maximum, step = max((angle(a, b), j+1) for j, (a, b) in enumerate(zip(correction, correction[1:])))
            family = ("wrist" if name.startswith("Hand_") else "forearm" if name.startswith("ForeArm_")
                      else "supports" if name.startswith(("Knu_", "WristSupport", "ElbowSupport")) else "finger")
            previous = summary[clip].get(family)
            if previous is None or maximum > previous["numericAdjustmentChangeDeg"]:
                summary[clip][family] = {"numericAdjustmentChangeDeg": maximum, "bone": name,
                                         "clipProgress": step/rate/end,
                                         "baselineChangeDeg": angle(original[step-1], original[step]),
                                         "candidateChangeDeg": angle(adjusted[step-1], adjusted[step])}
    report = {"samplesPerSecond": rate, "clips": summary}
    qa = OUTPUT / "qa"
    qa.mkdir(exist_ok=True)
    (qa/f"motion-verification-{rate}hz.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
