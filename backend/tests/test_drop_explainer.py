from alembic import command
from sqlalchemy import create_engine, text

from reelcraft.storage.db import alembic_config

NOW = "2026-12-01 00:00:00"


def test_migration_drops_explainer_rows_and_keeps_reels(tmp_path):
    url = f"sqlite:///{tmp_path / 'old.db'}"
    command.upgrade(alembic_config(url), "b7c1e9a4d2f3")
    engine = create_engine(url)
    with engine.begin() as c:
        for pid, kind in (("r", "reel"), ("e", "explainer")):
            c.execute(
                text(
                    "INSERT INTO projects (id, name, kind, template, autopilot, created_at,"
                    " updated_at) VALUES (:id, :id, :kind, 'auto', 0, :now, :now)"
                ),
                {"id": pid, "kind": kind, "now": NOW},
            )
            c.execute(
                text(
                    "INSERT INTO step_runs (project_id, step, status, progress, cancel_requested)"
                    " VALUES (:id, 'render', 'done', 100, 0)"
                ),
                {"id": pid},
            )
        c.execute(text("INSERT INTO settings VALUES ('remotion_home', '/x', :now)"), {"now": NOW})
    command.upgrade(alembic_config(url), "head")
    with engine.begin() as c:
        assert [p for (p,) in c.execute(text("SELECT id FROM projects"))] == ["r"]
        assert [p for (p,) in c.execute(text("SELECT project_id FROM step_runs"))] == ["r"]
        assert not c.execute(text("SELECT key FROM settings WHERE key = 'remotion_home'")).all()
        assert "kind" not in {r[1] for r in c.execute(text("PRAGMA table_info(projects)"))}


def test_migration_drops_posting_tables_and_their_settings(tmp_path):
    url = f"sqlite:///{tmp_path / 'old.db'}"
    command.upgrade(alembic_config(url), "c4a7d1e8f2b6")
    engine = create_engine(url)
    with engine.begin() as c:
        for key in ("youtube_client_id", "autopilot_slots", "autopilot_pool"):
            c.execute(text("INSERT INTO settings VALUES (:k, 'x', :now)"), {"k": key, "now": NOW})
    command.upgrade(alembic_config(url), "head")
    with engine.begin() as c:
        tables = {
            r[0] for r in c.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))
        }
        assert not tables & {"posts", "accounts"}
        assert not c.execute(text("SELECT key FROM settings")).all()


def test_migration_drops_autopilot_and_keeps_its_projects(tmp_path):
    url = f"sqlite:///{tmp_path / 'old.db'}"
    command.upgrade(alembic_config(url), "f7d0a4b2c5e9")
    engine = create_engine(url)
    with engine.begin() as c:
        c.execute(text("INSERT INTO niches VALUES ('n', 'Kereta', :now)"), {"now": NOW})
        c.execute(
            text(
                "INSERT INTO projects (id, name, template, autopilot, niche_id, created_at,"
                " updated_at) VALUES ('p', 'p', 'auto', 1, 'n', :now, :now)"
            ),
            {"now": NOW},
        )
        for key in ("autopilot", "autopilot_pool", "ai_model"):
            c.execute(text("INSERT INTO settings VALUES (:k, 'x', :now)"), {"k": key, "now": NOW})
    command.upgrade(alembic_config(url), "head")
    with engine.begin() as c:
        tables = {
            r[0] for r in c.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))
        }
        assert "niches" not in tables
        assert [p for (p,) in c.execute(text("SELECT id FROM projects"))] == ["p"]
        assert [k for (k,) in c.execute(text("SELECT key FROM settings"))] == [
            "llm_model",
            "vision_model",
        ]
