"""Write a Bedrock .mcaddon as a deflated zip of the two pack folders."""
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKS = (
    ROOT / "behavior_packs" / "dwarfhold_bp",
    ROOT / "resource_packs" / "dwarfhold_rp",
)


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "StonewardHolds-1.5.0.mcaddon"
    for pack in PACKS:
        if not (pack / "manifest.json").is_file():
            raise SystemExit(f"missing manifest: {pack}")
    if out.exists():
        out.unlink()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for pack in PACKS:
            for path in pack.rglob("*"):
                if not path.is_file():
                    continue
                arc = path.relative_to(ROOT / pack.parent.parent).as_posix()
                # behavior_packs/dwarfhold_bp/... -> dwarfhold_bp/...
                arc = "/".join(arc.split("/")[1:])
                zf.write(path, arc)
    if not zipfile.is_zipfile(out):
        raise SystemExit("wrote a file Minecraft will not accept as a zip")
    with zipfile.ZipFile(out) as zf:
        names = zf.namelist()
        bad = zf.testzip()
        if bad:
            raise SystemExit(f"corrupt entry: {bad}")
        if any("\\" in name for name in names):
            raise SystemExit("zip contains backslash paths")
        needed = ("dwarfhold_bp/manifest.json", "dwarfhold_rp/manifest.json")
        missing = [name for name in needed if name not in names]
        if missing:
            raise SystemExit(f"missing {missing}")
    print(f"wrote {out} ({out.stat().st_size} bytes, {len(names)} entries)")


if __name__ == "__main__":
    main()
