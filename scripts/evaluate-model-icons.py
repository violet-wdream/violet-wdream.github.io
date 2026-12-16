"""Compare automatic candidates with saved crops without changing the working set."""
import argparse
import json
import math
from pathlib import Path
from statistics import median


def iou(a, b):
    common = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    return common / ((a[2] - a[0]) ** 2 + (b[2] - b[0]) ** 2 - common)


def evaluate(queue, overrides, baseline):
    rows = []
    for item in queue["items"]:
        key = item["baseKey"]
        ref = overrides.get(key, {})
        if "error" in item or "avatarBox" not in ref:
            continue
        if item["route"] == "override":
            raise ValueError("Old report contains manual scores. Run Step 02 again.")
        a, b = item["avatarBox"], ref["avatarBox"]
        side = b[2] - b[0]
        center = math.hypot(a[0] + a[2] - b[0] - b[2], a[1] + a[3] - b[1] - b[3]) / (2 * side)
        row = {"key": key, "tier": item["confidence"], "iou": iou(a, b), "centerError": center,
               "sizeError": abs((a[2] - a[0]) / side - 1), "box": a, "reference": b}
        if "focus" in ref:
            row["focusError"] = math.dist([item["focus"][k] for k in "xy"], [ref["focus"][k] for k in "xy"])
        if "coverScale" in ref:
            row["scaleError"] = abs(item["coverScale"] - ref["coverScale"])
        if key in baseline:
            row["delta"] = row["iou"] - iou(baseline[key]["box"], b)
        rows.append(row)
    if not rows:
        raise ValueError("No matched, calibrated captures")
    summary = {}
    for tier in ("all", "high", "medium", "low"):
        group = [r for r in rows if tier == "all" or r["tier"] == tier]
        if not group:
            continue
        stats = {"count": len(group), "below0.5": sum(r["iou"] < 0.5 for r in group)}
        for field in ("iou", "centerError", "sizeError", "focusError", "scaleError"):
            values = [r[field] for r in group if field in r]
            if values:
                stats[field] = round(median(values), 4)
        summary[tier] = stats
    return {"summary": summary, "improved": [r["key"] for r in rows if r.get("delta", 0) > 0],
            "regressed": [r["key"] for r in rows if r.get("delta", 0) < 0],
            "rows": sorted(rows, key=lambda r: r["iou"])}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--queue", type=Path, default=Path(".tmp-model-captures/review-queues.json"))
    parser.add_argument("--overrides", type=Path, default=Path("scripts/model-icon-overrides.json"))
    parser.add_argument("--baseline", type=Path, help="An earlier evaluation JSON for the same captures")
    parser.add_argument("--output", type=Path, default=Path(".tmp-model-captures/evaluation.json"))
    args = parser.parse_args()
    baseline = {}
    if args.baseline:
        baseline = {r["key"]: r for r in json.loads(args.baseline.read_text(encoding="utf-8"))["rows"]}
    report = evaluate(json.loads(args.queue.read_text(encoding="utf-8")),
                      json.loads(args.overrides.read_text(encoding="utf-8")), baseline)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    print(f"improved={len(report['improved'])} regressed={len(report['regressed'])} -> {args.output}")


if __name__ == "__main__":
    main()
