import shutil
from pathlib import Path

DIR = Path(__file__).parent / "fonts"  # SIL OFL fonts, licences beside them
BUNDLED = ("Plus Jakarta Sans", "Montserrat", "Oswald")


def install(work: Path) -> None:
    """Copy the bundled fonts to work/fonts, where the filters read them by relative path."""
    shutil.copytree(DIR, work / "fonts", dirs_exist_ok=True)


def regular(family: str) -> str | None:
    """Relative path (from the work dir) of a bundled family's regular face, else None."""
    return f"fonts/{family.replace(' ', '')}-Regular.ttf" if family in BUNDLED else None
